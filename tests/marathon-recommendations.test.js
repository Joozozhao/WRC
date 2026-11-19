const test = require('node:test')
const assert = require('node:assert/strict')
const { createService, hasAdminDuty } = require('../utils/marathon-recommendations.js')

const READ_ENDPOINT = 'test/marathon/read'
const WRITE_ENDPOINT = 'test/marathon/write'
const DEFAULT_IDS = ['race-a', 'race-b', 'race-c']
const EVENTS = [
  { id: 'race-a', name: '赛事 A 全称', shortName: '赛事 A' },
  { id: 'race-b', name: '赛事 B 全称', shortName: '赛事 B' },
  { id: 'race-c', name: '赛事 C 全称', shortName: '赛事 C' },
  { id: 'race-d', name: '赛事 D 全称' },
  { id: 'race-e', name: '缺海报赛事' }
]
const POSTERS = Object.fromEntries(['race-a', 'race-b', 'race-c', 'race-d'].map(id => [
  id, '/images/marathon/' + id + '.jpg'
]))

function copy(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
}

function remoteResponse(ids = DEFAULT_IDS, revision = 1) {
  return {
    statusCode: 200,
    data: {
      success: true,
      data: { revision, items: ids.map((id, index) => ({ event_id: id, sort_order: index })) }
    }
  }
}

// All I/O stays in these per-test fakes; the production request helper is never loaded.
function harness({ enabled = false, config = {}, storage = new Map(), login, respond } = {}) {
  const calls = { reads: [], writes: [], logins: [], requests: [], order: [] }
  const wxApi = {
    getStorageSync(key) {
      calls.reads.push(key)
      return copy(storage.get(key))
    },
    setStorageSync(key, value) {
      calls.writes.push({ key, value: copy(value) })
      storage.set(key, copy(value))
    },
    login(options) {
      calls.logins.push(options)
      calls.order.push('login')
      if (login) login(options)
      else options.success({ code: 'fresh-code-' + calls.logins.length })
    }
  }
  const options = {
    config: {
      enabled, limit: 3, readEndpoint: READ_ENDPOINT, writeEndpoint: WRITE_ENDPOINT,
      defaultIds: DEFAULT_IDS.slice(), posters: { ...POSTERS }, ...config
    },
    events: copy(EVENTS),
    wxApi,
    request(endpoint, method, data, message, success, fail) {
      const request = { endpoint, method, data: copy(data), message, success, fail }
      calls.requests.push(request)
      calls.order.push('request')
      assert.ok(respond, '测试必须显式提供远程响应；不得使用实际网络')
      respond(request, calls.requests.length)
    }
  }
  return { service: createService(options), reopen: () => createService(options), wxApi, calls, storage }
}

function adminContext(state, extra = {}) {
  return { state, userId: 101, duty: '管理员', ...extra }
}

function assertNoSideEffects(h) {
  assert.equal(h.calls.logins.length, 0, '未取得登录 code')
  assert.equal(h.calls.requests.length, 0, '未发送请求')
  assert.equal(h.calls.writes.length, 0, '未写入本机预览')
}

const ADMIN_DUTIES = [
  '管理员', ' 管理员 ', '团长,管理员', '管理员，团长', '团长/管理员',
  '管理员／团长', '团长、管理员', '团长\t管理员\n跑友'
]
const OTHER_DUTIES = [
  '团长', '副团长', '跑友', '超级管理员', '管理员助理', '非管理员',
  '团长,管理员助理', '', undefined, null, ['管理员'], { duty: '管理员' }, true, 1
]

test('管理员必须是独立职责标签；团长、近似名称和非字符串均不算', () => {
  for (const duty of ADMIN_DUTIES) assert.equal(hasAdminDuty(duty), true, String(duty))
  for (const duty of OTHER_DUTIES) assert.equal(hasAdminDuty(duty), false, String(duty))
})

for (const enabled of [false, true]) {
  const mode = enabled ? '远程' : '本机预览'

  test(mode + '：准确的管理员职责允许操作，保持调用方原状态', async () => {
    for (const duty of ADMIN_DUTIES) {
      const h = harness({ enabled, respond: request => request.success(remoteResponse(['race-a', 'race-b'])) })
      const state = h.service.defaultState()
      const before = copy(state)
      const saved = await h.service.setRecommended('race-c', false, adminContext(state, { duty }))
      assert.deepEqual(saved.ids, ['race-a', 'race-b'])
      assert.equal(saved.localOnly, !enabled)
      assert.equal(saved.source, enabled ? 'server' : 'preview')
      assert.deepEqual(state, before)
      assert.equal(h.calls.requests.length, enabled ? 1 : 0)
      assert.equal(h.calls.writes.length, enabled ? 0 : 1)
    }
  })

  test(mode + '：团长及非管理员不能靠客户端 role/is_admin 标记保存', async () => {
    for (const duty of OTHER_DUTIES) {
      const h = harness({ enabled })
      const state = h.service.defaultState()
      const before = copy(state)
      await assert.rejects(h.service.setRecommended('race-c', false, adminContext(state, {
        duty, role: '管理员', is_admin: true
      })), { code: 'FORBIDDEN' }, String(duty))
      assertNoSideEffects(h)
      assert.deepEqual(state, before)
    }
  })

  test(mode + '：未登录及无效账号不能保存，即使职责为管理员', async () => {
    for (const userId of [undefined, null, '', 0, -1, 'not-a-user']) {
      const h = harness({ enabled })
      await assert.rejects(h.service.setRecommended('race-c', false, adminContext(
        h.service.defaultState(), { userId }
      )), { code: 'FORBIDDEN' }, String(userId))
      assertNoSideEffects(h)
    }
  })

  test(mode + '：第 3 场可保存，第 4 场在登录、请求或存储前被阻止', async () => {
    const h = harness({
      enabled, config: { defaultIds: ['race-a', 'race-b'] },
      respond: request => request.success(remoteResponse(DEFAULT_IDS))
    })
    const saved = await h.service.setRecommended('race-c', true, adminContext(h.service.defaultState()))
    assert.deepEqual(saved.ids, DEFAULT_IDS)
    assert.equal(saved.items.length, 3)
    const before = copy(saved)
    const counts = [h.calls.logins.length, h.calls.requests.length, h.calls.writes.length]
    await assert.rejects(h.service.setRecommended('race-d', true, adminContext(saved)), {
      code: 'LIMIT_EXCEEDED'
    })
    assert.deepEqual([h.calls.logins.length, h.calls.requests.length, h.calls.writes.length], counts)
    assert.deepEqual(saved, before)
  })

  test(mode + '：缺失或无效海报不能推荐，也不借用其他赛事海报', async () => {
    const cases = [
      { id: 'race-e', posters: POSTERS, code: 'POSTER_REQUIRED' },
      ...['', ' ', 'http://cdn.example.test/poster.jpg', '/images/redesign/other-race.jpg'].map(poster => ({
        id: 'race-d', posters: { ...POSTERS, 'race-d': poster }, code: 'INVALID_RESPONSE'
      }))
    ]
    for (const { id, posters, code } of cases) {
      const h = harness({ enabled, config: { defaultIds: ['race-a'], posters } })
      const state = h.service.defaultState()
      const before = copy(state)
      await assert.rejects(h.service.setRecommended(id, true, adminContext(state)), { code })
      const decorated = h.service.decorate(EVENTS, state).find(event => event.id === id)
      assert.equal(decorated.isRecommended, false)
      assert.equal(decorated.hasRecommendationPoster, false)
      assertNoSideEffects(h)
      assert.deepEqual(state, before)
    }
  })
}

test('本机预览：取消保持剩余顺序，新推荐追加，重复推荐不重复或移位', async () => {
  const h = harness()
  let state = h.service.defaultState()
  state = await h.service.setRecommended('race-b', false, adminContext(state))
  assert.deepEqual(state.ids, ['race-a', 'race-c'])
  state = await h.service.setRecommended('race-d', true, adminContext(state))
  assert.deepEqual(state.ids, ['race-a', 'race-c', 'race-d'])
  state = await h.service.setRecommended('race-c', true, adminContext(state))
  assert.deepEqual(state.ids, ['race-a', 'race-c', 'race-d'])
  assert.deepEqual(state.items.map(item => item.order), [0, 1, 2])
  assert.equal(state.items[2].name, '赛事 D 全称')
  assert.deepEqual(h.service.defaultState().ids, DEFAULT_IDS)
})

test('本机预览：取消全部持久化空列表，重新创建服务后也不恢复初始推荐', async () => {
  const h = harness()
  let state = await h.service.load(101)
  for (const id of DEFAULT_IDS) {
    state = await h.service.setRecommended(id, false, adminContext(state))
  }
  assert.deepEqual(state.ids, [])
  assert.deepEqual(state.items, [])
  assert.equal(state.revision, 3)
  assert.deepEqual(h.calls.writes.at(-1).value.ids, [])
  for (const service of [h.service, h.reopen()]) {
    const loaded = await service.load(101)
    assert.deepEqual(loaded.ids, [])
    assert.deepEqual(loaded.items, [])
    assert.equal(loaded.revision, 3)
    assert.equal(loaded.source, 'preview')
    assert.equal(loaded.localOnly, true)
    assert.ok(service.decorate(EVENTS, loaded).every(event => !event.isRecommended))
  }
  assert.equal(h.calls.logins.length, 0)
  assert.equal(h.calls.requests.length, 0)
})

test('本机预览：不同账号分别保存，游客读取默认配置，切回原账号恢复自己的预览', async () => {
  const h = harness()
  await h.service.setRecommended('race-a', false, adminContext(await h.service.load(101)))
  assert.deepEqual((await h.service.load(202)).ids, DEFAULT_IDS)
  await h.service.setRecommended('race-b', false, adminContext(await h.service.load(202), { userId: 202 }))
  assert.equal(h.storage.size, 2)
  assert.notEqual(h.calls.writes[0].key, h.calls.writes[1].key)
  const reads = h.calls.reads.length
  for (const userId of [0, undefined, null]) {
    const guest = await h.service.load(userId)
    assert.deepEqual(guest.ids, DEFAULT_IDS)
    assert.equal(guest.source, 'default')
  }
  assert.equal(h.calls.reads.length, reads, '游客不读取账号预览存储')
  assert.deepEqual((await h.reopen().load('101')).ids, ['race-b', 'race-c'])
  assert.deepEqual((await h.reopen().load(202)).ids, ['race-a', 'race-c'])
  assert.equal(h.calls.requests.length, 0)
})

test('本机预览：两个服务持有同版本时，过期保存拒绝覆盖，刷新后可以继续', async () => {
  const h = harness()
  const other = h.reopen()
  const first = await h.service.load(101)
  const stale = await other.load(101)
  const before = copy(stale)
  const saved = await h.service.setRecommended('race-c', false, adminContext(first))
  await assert.rejects(other.setRecommended('race-b', false, adminContext(stale)), { code: 'REVISION_CONFLICT' })
  assert.equal(h.calls.writes.length, 1)
  assert.deepEqual(stale, before)
  assert.deepEqual(await other.load(101), saved)
  const refreshed = await other.load(101)
  const next = await other.setRecommended('race-b', false, adminContext(refreshed))
  assert.deepEqual(next.ids, ['race-a'])
  assert.equal(next.revision, 2)
  assert.equal(h.calls.logins.length, 0)
  assert.equal(h.calls.requests.length, 0)
})

test('远程读取：明确的空列表覆盖默认推荐和已有本机预览，不回填任何赛事', async () => {
  const preview = harness()
  await preview.service.setRecommended('race-a', false, adminContext(preview.service.defaultState()))
  const h = harness({
    enabled: true, storage: preview.storage,
    respond: request => request.success(remoteResponse([], 0))
  })
  for (const userId of [101, 202, 0]) {
    const state = await h.reopen().load(userId)
    assert.deepEqual(state.ids, [])
    assert.deepEqual(state.items, [])
    assert.equal(state.revision, 0)
    assert.equal(state.source, 'server')
    assert.equal(state.localOnly, false)
    assert.ok(h.service.decorate(EVENTS, state).every(event => !event.isRecommended))
  }
  for (const request of h.calls.requests) {
    assert.equal(request.endpoint, READ_ENDPOINT)
    assert.equal(request.method, 'POST')
    assert.deepEqual(request.data, {})
    assert.equal(request.message, '')
  }
  assert.equal(h.calls.reads.length, 0)
  assert.equal(h.calls.writes.length, 0)
  assert.equal(h.calls.logins.length, 0)
})

test('远程读取：采用服务器顺序及海报，初始赛事可省略海报，读取不修改原响应', async () => {
  const response = remoteResponse([], 8)
  response.data.data.items = [
    { event_id: 'race-c', sort_order: 2, poster_url: 'https://cdn.example.test/c.jpg' },
    { event_id: 'race-a', sort_order: 0 },
    { event_id: 'race-d', sort_order: 1, poster_url: 'https://cdn.example.test/d.jpg' }
  ]
  response.data.data.posters = { 'race-e': 'https://cdn.example.test/e.jpg' }
  const before = copy(response)
  const h = harness({ enabled: true, respond: request => request.success(response) })
  const state = await h.service.load(101)
  assert.deepEqual(state.ids, ['race-a', 'race-d', 'race-c'])
  assert.deepEqual(state.items.map(item => item.order), [0, 1, 2])
  assert.deepEqual(state.items.map(item => item.posterUrl), [
    POSTERS['race-a'], 'https://cdn.example.test/d.jpg', 'https://cdn.example.test/c.jpg'
  ])
  assert.equal(state.items[1].name, '赛事 D 全称')
  assert.equal(state.revision, 8)
  assert.equal(h.service.decorate(EVENTS, state).find(event => event.id === 'race-e').hasRecommendationPoster, true)
  assert.deepEqual(response, before)
})

test('远程保存：取消最后一场接受服务器空列表，重建服务后回读仍为空', async () => {
  const h = harness({
    enabled: true,
    respond: (request, index) => request.success(index === 1
      ? remoteResponse(['race-a'], 5) : remoteResponse([], 6))
  })
  const initial = await h.service.load(101)
  const saved = await h.service.setRecommended('race-a', false, adminContext(initial))
  assert.deepEqual(saved.ids, [])
  assert.deepEqual(saved.items, [])
  assert.equal(saved.revision, 6)
  assert.equal(saved.source, 'server')
  const loaded = await h.reopen().load(202)
  assert.deepEqual(loaded, saved)
  assert.deepEqual(h.calls.requests.map(request => request.endpoint), [READ_ENDPOINT, WRITE_ENDPOINT, READ_ENDPOINT])
  assert.deepEqual(h.calls.requests[1].data, {
    event_id: 'race-a', recommended: 0, expected_revision: 5, code: 'fresh-code-1'
  })
  assert.equal(h.calls.reads.length, 0)
  assert.equal(h.calls.writes.length, 0)
})

test('远程保存：每次获取新 wx.login code，只发送约定字段，并采用完整服务器结果', async () => {
  const h = harness({
    enabled: true,
    respond: (request, index) => request.success(remoteResponse(
      index === 1 ? ['race-b', 'race-a'] : ['race-b', 'race-a', 'race-c'], index + 6
    ))
  })
  const initial = h.service.defaultState()
  const extra = { code: 'cached-code', role: '管理员', id: 101, user_id: 101, is_admin: true }
  const first = await h.service.setRecommended('race-c', false, adminContext(initial, extra))
  assert.deepEqual(first.ids, ['race-b', 'race-a'])
  assert.equal(first.revision, 7)
  const second = await h.service.setRecommended('race-c', true, adminContext(first, extra))
  assert.deepEqual(second.ids, ['race-b', 'race-a', 'race-c'])
  assert.equal(second.revision, 8)
  assert.equal(second.source, 'server')
  assert.equal(second.localOnly, false)
  assert.deepEqual(h.calls.order, ['login', 'request', 'login', 'request'])
  assert.deepEqual(h.calls.requests.map(request => request.data), [
    { event_id: 'race-c', recommended: 0, expected_revision: 0, code: 'fresh-code-1' },
    { event_id: 'race-c', recommended: 1, expected_revision: 7, code: 'fresh-code-2' }
  ])
  for (const request of h.calls.requests) {
    assert.equal(request.endpoint, WRITE_ENDPOINT)
    assert.equal(request.method, 'POST')
    assert.equal(request.message, '')
  }
  assert.deepEqual(initial.ids, DEFAULT_IDS)
  assert.deepEqual(first.ids, ['race-b', 'race-a'])
  assert.equal(h.calls.reads.length, 0)
  assert.equal(h.calls.writes.length, 0)
})

test('远程保存：登录完成前不请求，服务器确认前不返回乐观成功', { timeout: 1000 }, async () => {
  let pendingLogin
  let pendingRequest
  const h = harness({
    enabled: true,
    login: options => { pendingLogin = options },
    respond: request => { pendingRequest = request }
  })
  const state = h.service.defaultState()
  const before = copy(state)
  let settled = false
  const saving = h.service.setRecommended('race-c', false, adminContext(state))
  saving.then(() => { settled = true }, () => { settled = true })
  assert.equal(h.calls.logins.length, 1)
  assert.equal(h.calls.requests.length, 0)
  pendingLogin.success({ code: 'newly-issued-code' })
  await Promise.resolve()
  assert.ok(pendingRequest)
  assert.equal(pendingRequest.data.code, 'newly-issued-code')
  assert.equal(settled, false)
  assert.deepEqual(state, before)
  pendingRequest.success(remoteResponse(['race-a', 'race-b']))
  const saved = await saving
  assert.deepEqual(saved.ids, ['race-a', 'race-b'])
  assert.equal(h.calls.writes.length, 0)
})

for (const [label, login] of [
  ['缺少登录接口', null],
  ['登录失败', options => options.fail({ errMsg: 'login:fail' })],
  ['登录结果为空', options => options.success(null)],
  ['登录结果缺 code', options => options.success({})],
  ['登录结果 code 为空', options => options.success({ code: '' })]
]) {
  test('远程保存：' + label + '时拒绝，不使用上下文里的旧 code', async () => {
    const h = harness({ enabled: true, login })
    if (login === null) delete h.wxApi.login
    const state = h.service.defaultState()
    const before = copy(state)
    await assert.rejects(h.service.setRecommended('race-c', false, adminContext(state, {
      code: 'old-code', openId: 'client-openid'
    })), { code: 'LOGIN_REQUIRED' })
    assert.equal(h.calls.requests.length, 0)
    assert.equal(h.calls.writes.length, 0)
    assert.deepEqual(state, before)
  })
}

const REJECTIONS = [
  { label: 'HTTP 403 / 管理员校验拒绝', statusCode: 403, code: 'FORBIDDEN', message: '服务器确认并非管理员' },
  { label: 'HTTP 409 / 版本冲突', statusCode: 409, code: 'REVISION_CONFLICT', message: '已有新版本' },
  { label: 'HTTP 200 / 业务拒绝', statusCode: 200, code: 'LIMIT_EXCEEDED', message: '服务器已满 3 场' },
  { label: 'HTTP 500 / success true 仍失败', statusCode: 500 },
  { label: '网络失败', network: true, code: 'NETWORK_ERROR' }
]

for (const operation of ['读取', '保存']) {
  for (const rejection of REJECTIONS) {
    test('远程' + operation + '：' + rejection.label + '不假成功、不写预览', async () => {
      const h = harness({
        enabled: true,
        respond(request) {
          if (rejection.network) return request.fail({ errMsg: 'request:fail' })
          const response = remoteResponse(['race-a', 'race-b'])
          response.statusCode = rejection.statusCode
          if (rejection.code) response.data = {
            success: false, code: rejection.code, error: rejection.message
          }
          request.success(response)
        }
      })
      const state = h.service.defaultState()
      const before = copy(state)
      await assert.rejects(operation === '读取' ? h.service.load(101)
        : h.service.setRecommended('race-c', false, adminContext(state)), error => {
        assert.equal(error.code, rejection.code || 'RECOMMENDATION_ERROR')
        if (rejection.message) assert.equal(error.message, rejection.message)
        return true
      })
      assert.deepEqual(state, before)
      assert.equal(h.calls.requests.length, 1)
      assert.equal(h.calls.logins.length, operation === '保存' ? 1 : 0)
      assert.equal(h.calls.writes.length, 0)
    })
  }
}

const MALFORMED_RESPONSES = [
  ['响应为空', () => null],
  ['缺少响应体', () => ({ statusCode: 200 })],
  ['success 非布尔 true', () => ({ statusCode: 200, data: { success: 1, data: remoteResponse().data.data } })],
  ['success true 却缺 data', () => ({ statusCode: 200, data: { success: true } })],
  ['items 不是列表', () => ({ ...remoteResponse(), data: { success: true, data: { revision: 1, items: {} } } })],
  ['缺少 revision', () => {
    const response = remoteResponse()
    delete response.data.data.revision
    return response
  }],
  ...['1', -1, 1.5].map(revision => ['revision 无效：' + revision, () => remoteResponse(DEFAULT_IDS, revision)]),
  ['赛事重复', () => remoteResponse(['race-a', 'race-a'])],
  ['超过 3 场', () => remoteResponse(['race-a', 'race-b', 'race-c', 'race-d'])],
  ['赛事未知', () => remoteResponse(['unknown-race'])],
  ['推荐赛事缺海报', () => remoteResponse(['race-e'])],
  ['item 为空', () => ({ ...remoteResponse(), data: { success: true, data: { revision: 1, items: [null] } } })],
  ['海报 URL 无效', () => {
    const response = remoteResponse(['race-a'])
    response.data.data.items[0].poster_url = 'http://cdn.example.test/a.jpg'
    return response
  }],
  ['缺少 HTTP 状态', () => {
    const response = remoteResponse()
    delete response.statusCode
    return response
  }],
  ['HTTP 状态不是数字', () => ({ ...remoteResponse(), statusCode: 'not-a-status' })],
  ['posters 不是映射', () => {
    const response = remoteResponse()
    response.data.data.posters = []
    return response
  }],
  ['sort_order 不是数字', () => {
    const response = remoteResponse()
    response.data.data.items[0].sort_order = 'not-an-order'
    return response
  }]
]

for (const operation of ['读取', '保存']) {
  for (const [label, makeResponse] of MALFORMED_RESPONSES) {
    test('远程' + operation + '：畸形响应「' + label + '」必须拒绝', async () => {
      const h = harness({ enabled: true, respond: request => request.success(makeResponse()) })
      const state = h.service.defaultState()
      const before = copy(state)
      await assert.rejects(operation === '读取' ? h.service.load(101)
        : h.service.setRecommended('race-c', false, adminContext(state)), Error,
      label + '不能被当作保存或读取成功')
      assert.deepEqual(state, before)
      assert.equal(h.calls.writes.length, 0)
    })
  }
}

for (const revision of [4, 3]) {
  test('远程保存：响应版本 ' + revision + ' 未超过提交版本 4，不能宣称保存成功', async () => {
    const h = harness({
      enabled: true,
      respond: (request, index) => request.success(remoteResponse(index === 1 ? DEFAULT_IDS : ['race-a', 'race-b'],
        index === 1 ? 4 : revision))
    })
    const state = await h.service.load(101)
    const before = copy(state)
    await assert.rejects(h.service.setRecommended('race-c', false, adminContext(state)), Error,
      '保存成功的完整配置必须带递增版本，原版本或回退版本不能假成功')
    assert.deepEqual(state, before)
    assert.equal(h.calls.writes.length, 0)
  })
}

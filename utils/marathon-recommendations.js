const defaultConfig = require('./marathon-recommendation-config.js')
const marathonEvents = require('./marathon-events.js')

function hasAdminDuty(duty) {
  return typeof duty === 'string' && duty.split(/[,，/／、\s]+/).includes('管理员')
}

function failure(message, code) {
  const error = new Error(message)
  error.code = code || 'RECOMMENDATION_ERROR'
  return error
}

function validPoster(value) {
  return typeof value === 'string' && (
    /^https:\/\/[^\s/]+\/[^\s]*$/i.test(value) ||
    /^\/images\/marathon\/[a-zA-Z0-9_-]+\.(?:jpg|jpeg|png|webp)$/.test(value)
  )
}

function createService(options = {}) {
  const config = Object.assign({}, defaultConfig, options.config || {})
  const events = options.events || marathonEvents.getMarathonEvents('all')
  const byId = Object.create(null)
  events.forEach(event => { byId[String(event.id)] = event })
  const sdk = () => options.wxApi || (typeof wx !== 'undefined' ? wx : null)
  const storageKey = userId => 'wrc-marathon-recommend-preview-v1:' + userId

  function stateFor(ids, posters, revision, source) {
    if (!Array.isArray(ids) || ids.length > config.limit || new Set(ids).size !== ids.length) {
      throw failure('首页最多推荐 3 场赛事', 'LIMIT_EXCEEDED')
    }
    if (!Number.isInteger(revision) || revision < 0) throw failure('推荐配置版本无效', 'INVALID_RESPONSE')
    const activeIds = ids.filter(id => !config.retiredIds.includes(id))
    const posterMap = Object.assign({}, config.posters)
    Object.keys(posters || {}).forEach(id => {
      if (!byId[id]) return
      if (!validPoster(posters[id])) throw failure('赛事海报地址无效', 'INVALID_RESPONSE')
      posterMap[id] = posters[id]
    })
    const items = activeIds.map((id, index) => {
      const event = byId[id]
      if (!event || !validPoster(posterMap[id])) throw failure('推荐赛事或海报未配置', 'POSTER_REQUIRED')
      return { id, name: event.shortName || event.name, posterUrl: posterMap[id], order: index }
    })
    return { ids: activeIds, items, posters: posterMap, revision, source, localOnly: !config.enabled }
  }

  function defaultState() {
    const ids = config.defaultIds.filter(id => byId[id] && validPoster(config.posters[id])).slice(0, config.limit)
    return stateFor(ids, {}, 0, 'default')
  }

  function previewState(userId) {
    const api = sdk()
    if (!(Number(userId) > 0) || !api || typeof api.getStorageSync !== 'function') return defaultState()
    try {
      const saved = api.getStorageSync(storageKey(userId))
      if (saved && saved.schema === 1) return stateFor(saved.ids, saved.posters, saved.revision, 'preview')
    } catch (error) {
      // 损坏或过期的预览配置不影响公开首页。
    }
    return defaultState()
  }

  function parseRemote(data) {
    if (!data || !Array.isArray(data.items)) throw failure('推荐配置返回不完整', 'INVALID_RESPONSE')
    if (data.posters !== undefined && (!data.posters || typeof data.posters !== 'object' || Array.isArray(data.posters))) {
      throw failure('赛事海报配置无效', 'INVALID_RESPONSE')
    }
    if (data.items.some(item => !item || typeof item.event_id !== 'string' || !Number.isInteger(item.sort_order) || item.sort_order < 0)) {
      throw failure('推荐赛事顺序无效', 'INVALID_RESPONSE')
    }
    const items = data.items.slice().sort((a, b) => Number(a.sort_order) - Number(b.sort_order))
    const posters = Object.assign({}, data.posters || {})
    items.forEach(item => { if (item.poster_url) posters[item.event_id] = item.poster_url })
    return stateFor(items.map(item => item.event_id), posters, data.revision, 'server')
  }

  function request(endpoint, data) {
    return new Promise((resolve, reject) => {
      const send = options.request || require('./util.js').request
      send(endpoint, 'POST', data, '', res => {
        const body = res && res.data
        if (!res || !Number.isInteger(res.statusCode) || res.statusCode < 200 || res.statusCode >= 300 || !body || body.success !== true) {
          reject(failure((body && (body.error || body.message)) || '推荐同步失败，请稍后重试', body && body.code))
          return
        }
        try { resolve(parseRemote(body.data)) } catch (error) { reject(error) }
      }, () => reject(failure('网络连接失败，请稍后重试', 'NETWORK_ERROR')))
    })
  }

  function load(userId) {
    return config.enabled ? request(config.readEndpoint, {}) : Promise.resolve(previewState(userId))
  }

  function loginCode() {
    return new Promise((resolve, reject) => {
      const api = sdk()
      if (!api || typeof api.login !== 'function') return reject(failure('请重新登录后操作', 'LOGIN_REQUIRED'))
      api.login({
        success: res => res && res.code ? resolve(res.code) : reject(failure('微信登录失败，请重试', 'LOGIN_REQUIRED')),
        fail: () => reject(failure('微信登录失败，请重试', 'LOGIN_REQUIRED'))
      })
    })
  }

  async function setRecommended(eventId, recommended, context) {
    const { state, userId, duty } = context || {}
    if (!(Number(userId) > 0) || !hasAdminDuty(duty)) throw failure('仅管理员可设置首页推荐', 'FORBIDDEN')
    if (!state || !byId[eventId] || typeof recommended !== 'boolean') throw failure('请刷新推荐配置后重试', 'INVALID_REQUEST')
    const ids = state.ids.filter(id => id !== eventId)
    if (recommended) {
      if (!state.ids.includes(eventId)) ids.push(eventId)
      else ids.splice(state.ids.indexOf(eventId), 0, eventId)
    }
    // 在请求前验证数量与海报；服务器仍须独立校验。
    const next = stateFor(ids, state.posters, state.revision + 1, config.enabled ? 'server' : 'preview')
    if (config.enabled) {
      const code = await loginCode()
      const saved = await request(config.writeEndpoint, {
        event_id: eventId, recommended: recommended ? 1 : 0,
        expected_revision: state.revision, code
      })
      if (saved.revision <= state.revision || saved.ids.includes(eventId) !== recommended) {
        throw failure('推荐保存结果未确认，请刷新后重试', 'INVALID_RESPONSE')
      }
      return saved
    }
    const current = previewState(userId)
    if (current.revision !== state.revision) throw failure('推荐配置已变更，请刷新后重试', 'REVISION_CONFLICT')
    const api = sdk()
    if (!api || typeof api.setStorageSync !== 'function') throw failure('本机预览无法保存，请重试', 'STORAGE_ERROR')
    try {
      api.setStorageSync(storageKey(userId), { schema: 1, ids: next.ids, posters: next.posters, revision: next.revision })
    } catch (error) {
      throw failure('本机预览无法保存，请重试', 'STORAGE_ERROR')
    }
    return next
  }

  function decorate(list, state) {
    const current = state || defaultState()
    return list.map(event => Object.assign({}, event, {
      isRecommended: current.ids.includes(event.id),
      hasRecommendationPoster: validPoster(current.posters[event.id])
    }))
  }

  return { defaultState, load, setRecommended, decorate, localOnly: !config.enabled }
}

module.exports = { createService, hasAdminDuty, validPoster }

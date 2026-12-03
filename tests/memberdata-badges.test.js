const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const rootDir = path.resolve(__dirname, '..')
const badgesPath = path.join(rootDir, 'utils/profile-badges.js')
const pageJsPath = path.join(rootDir, 'pages/memberdata/memberdata.js')
const pageWxmlPath = path.join(rootDir, 'pages/memberdata/memberdata.wxml')
const pageWxssPath = path.join(rootDir, 'pages/memberdata/memberdata.wxss')

const badges = require(badgesPath)
const pageSource = fs.readFileSync(pageJsPath, 'utf8')
const wxmlSource = fs.readFileSync(pageWxmlPath, 'utf8')
const wxssSource = fs.readFileSync(pageWxssPath, 'utf8')

function createMemberDataHarness(userId = 10) {
  const requests = []
  let config
  const tabbarCalls = []
  const navigationCalls = []
  const app = { globalData: { userId }, editTabbar: () => tabbarCalls.push(true) }

  const sandbox = {
    Page: cfg => {
      config = cfg
    },
    getApp: () => app,
    require: name => {
      if (name === '../../utils/util.js') {
        return {
          request: (url, method, data, message, success, fail) => {
            requests.push({ url, method, data, message, success, fail })
          }
        }
      }
      if (name === '../../utils/profile-badges.js') {
        return badges
      }
      if (name === '../../utils/page-motion.js') return () => {}
      return require(path.resolve(path.dirname(pageJsPath), name))
    },
    wx: {
      switchTab: options => navigationCalls.push(options.url),
      navigateTo: () => {},
      showToast: () => {},
      hideTabBar: () => {}
    },
    console,
    Math,
    Number,
    String,
    Array,
    Object,
    JSON,
    Boolean,
    clearTimeout
  }

  vm.runInNewContext(pageSource, sandbox, { filename: pageJsPath })
  const page = Object.assign({}, config, {
    data: JSON.parse(JSON.stringify(config.data)),
    setData(patch, cb) {
      Object.assign(this.data, patch)
      if (typeof cb === 'function') cb()
    }
  })

  return { page, requests, app, tabbarCalls, navigationCalls }
}

test('profile-badges: 补全 genderType 与半马/全马完赛徽标判断', () => {
  assert.deepEqual(badges.resolveMarathonStatus({}), {
    known: false,
    hasFullMarathon: false,
    hasHalfMarathon: false
  })
  assert.deepEqual(badges.resolveMarathonStatus({ wholeTotal: 0, halfTotal: 2 }), {
    known: true,
    hasFullMarathon: false,
    hasHalfMarathon: true
  })
  assert.deepEqual(badges.resolveMarathonStatus({ wholeTotal: 1, halfTotal: 0 }), {
    known: true,
    hasFullMarathon: true,
    hasHalfMarathon: false
  })
  assert.deepEqual(badges.resolveMarathonStatus({ whole_total: '3', half_total: '5' }), {
    known: true,
    hasFullMarathon: true,
    hasHalfMarathon: false
  })

  const femaleRunner = badges.addProfileBadges({
    id: 2,
    sex: 2,
    region: '上海',
    wholeTotal: 1,
    halfTotal: 3
  })
  assert.equal(femaleRunner.genderLabel, '女')
  assert.equal(femaleRunner.genderType, 'female')
  assert.equal(femaleRunner.hasFullMarathon, true)
  assert.equal(femaleRunner.hasHalfMarathon, false)

  const unknownRunner = badges.addProfileBadges({ id: 3, sex: 1 })
  assert.equal(unknownRunner.genderLabel, '男')
  assert.equal(unknownRunner.genderType, 'male')
  assert.equal(unknownRunner.hasFullMarathon, false)
  assert.equal(unknownRunner.hasHalfMarathon, false)
})

test('profile-badges: 按历史打卡距离 (>=21km 半马 / >=42km 全马) 判定徽标并过滤驳回记录', () => {
  assert.deepEqual(badges.resolveCheckinMarathonStatus([]), {
    hasFullMarathon: false,
    hasHalfMarathon: false
  })
  assert.deepEqual(badges.resolveCheckinMarathonStatus([{ distance: 20.99, state: 1 }]), {
    hasFullMarathon: false,
    hasHalfMarathon: false
  })
  assert.deepEqual(badges.resolveCheckinMarathonStatus([{ distance: 21, state: 1 }]), {
    hasFullMarathon: false,
    hasHalfMarathon: true
  })
  assert.deepEqual(badges.resolveCheckinMarathonStatus([{ distance: '21.1', state: 0 }]), {
    hasFullMarathon: false,
    hasHalfMarathon: true
  })
  assert.deepEqual(badges.resolveCheckinMarathonStatus([{ distance: 41.99, state: 1 }]), {
    hasFullMarathon: false,
    hasHalfMarathon: true
  })
  assert.deepEqual(badges.resolveCheckinMarathonStatus([{ distance: 42, state: 1 }]), {
    hasFullMarathon: true,
    hasHalfMarathon: false
  })
  assert.deepEqual(badges.resolveCheckinMarathonStatus([
    { distance: 22, state: 1 },
    { distance: '42.195', state: 1 }
  ]), {
    hasFullMarathon: true,
    hasHalfMarathon: false
  })
  // 审核驳回（state === 2）的超距记录不计入
  assert.deepEqual(badges.resolveCheckinMarathonStatus([
    { distance: 42.195, state: 2 },
    { distance: 25, state: '2' },
    { distance: 21.5, state: 1 }
  ]), {
    hasFullMarathon: false,
    hasHalfMarathon: true
  })
  assert.deepEqual(badges.resolveCheckinMarathonStatus([
    { distance: 42, state: 2 }
  ]), {
    hasFullMarathon: false,
    hasHalfMarathon: false
  })
  // 跨页累积：第 1 页发现半马，第 2 页发现全马时升级为全马并互斥关闭半马
  const page1Status = badges.resolveCheckinMarathonStatus([{ distance: 23, state: 1 }])
  assert.deepEqual(page1Status, { hasFullMarathon: false, hasHalfMarathon: true })
  assert.deepEqual(badges.resolveCheckinMarathonStatus([{ distance: 42.2, state: 1 }], page1Status), {
    hasFullMarathon: true,
    hasHalfMarathon: false
  })
})

test('memberdata WXML/WXSS: 列表不显示男女徽标，半马/全马互斥并使用不同样式展示在名字后面', () => {
  assert.equal(wxmlSource.includes('item.genderLabel'), false)
  assert.equal(/is-male|is-female/.test(wxssSource), false)
  assert.match(wxmlSource, /<text\s+wx:if="\{\{item\.rank\s*<\s*10\}\}">0\{\{item\.rank\}\}<\/text>/)
  assert.match(wxmlSource, /<text\s+wx:if="\{\{item\.displayDistance !== '-' && item\.displayDistance !== '—'\}\}"\s+class="unit">KM<\/text>/)
  assert.match(wxmlSource, /wx:if="\{\{item\.showRunCount\}\}"[^>]*>ID \{\{item\.id\}\} · 跑步 \{\{item\.displayCount\}\} 次<\/text>/)
  assert.match(wxmlSource, /<text\s+wx:else\s+class="runner-meta">ID \{\{item\.id\}\}<\/text>/)
  assert.match(wxmlSource, /wx:if="\{\{item\.hasFullMarathon\}\}"[^>]*is-full-marathon[^>]*>全马</)

  // 徽标文字居中且上下左右内边距一致
  const appWxssSource = fs.readFileSync(path.resolve(__dirname, '../app.wxss'), 'utf8')
  assert.match(appWxssSource, /\.profile-badge\s*\{[^}]*padding:\s*8rpx;/)
  assert.match(appWxssSource, /\.profile-badge\s*\{[^}]*justify-content:\s*center;/)
  assert.equal(wxmlSource.includes('me-badge'), false)
  assert.match(wxssSource, /\.runner-tag\s*\{[^}]*padding:\s*8rpx;/)
  assert.match(wxmlSource, /wx:elif="\{\{item\.hasHalfMarathon\}\}"[^>]*is-half-marathon[^>]*>半马</)

  // 全马与半马具备各自独立样式，公里数调整为 60rpx 且 700 字重，排序按钮具备跑马灯动效
  const fullMatch = wxssSource.match(/\.runner-tag\.is-full-marathon\s*\{([^}]*)\}/)
  const halfMatch = wxssSource.match(/\.runner-tag\.is-half-marathon\s*\{([^}]*)\}/)
  assert.ok(fullMatch && halfMatch)
  assert.notEqual(fullMatch[1].trim(), halfMatch[1].trim())
  assert.match(wxssSource, /\.distance\s*\{[^}]*font-size:\s*60rpx/)
  assert.match(wxssSource, /\.distance\s*\{[^}]*font-weight:\s*700\b/)
  assert.match(wxmlSource, /sort-tabs-stage\s+dir-\{\{runnerDir\}\}/)
  assert.match(wxmlSource, /sort-tab-beam/)
  assert.match(wxssSource, /\.sort-tab-beam\s*\{[^}]*animation:\s*none/)
  assert.match(wxssSource, /\.sort-tab\.active\s+\.sort-tab-beam\s*\{[^}]*animation:\s*tabZebraScrollLeft/)
  assert.match(wxssSource, /\.sort-tabs-stage\.dir-left\s+\.sort-tab\.active\s+\.sort-tab-beam\s*\{[^}]*tabZebraScrollRight/)
  assert.match(wxssSource, /@keyframes\s+tabZebraScrollLeft/)
  assert.match(wxssSource, /@keyframes\s+tabZebraScrollRight/)

  // 排序按钮上方奔跑小人 GIF 及跨按钮跳跃动画
  assert.ok(wxmlSource.includes("isFemaleRunner ? '/images/runner-tab-female-wrc.gif' : '/images/runner-tab-male-wrc.gif'"))
  assert.match(wxmlSource, /sort-runner-carrier\s+at-tab-\{\{activeIndex\}\}/)
  assert.match(wxmlSource, /sort-runner-hopper\s+\{\{runnerHopPhase\}\}/)
  assert.match(wxssSource, /@keyframes\s+runnerJumpArcA/)
  assert.match(wxssSource, /@keyframes\s+runnerJumpArcB/)
  assert.match(wxssSource, /\.runner-gif\.facing-left\s*\{[^}]*scaleX\(-1\)/)
})

for (const gender of ['male', 'female']) {
  test(`memberdata GIF 资源: ${gender} 使用最新 WRC 动图`, () => {
    const gifPath = path.join(rootDir, `images/runner-tab-${gender}-wrc.gif`)
    assert.ok(fs.existsSync(gifPath), `缺少待交付资源: ${gifPath}`)
    const gif = fs.readFileSync(gifPath)
    assert.equal(gif.subarray(0, 6).toString('ascii'), 'GIF89a')
  })
}

test('memberdata page: 基于历史打卡记录翻页计算半马/全马徽标、早停短路、忽略手工成绩、限流并发与卸载保护', () => {
  const { page, requests } = createMemberDataHarness(10)
  page.onLoad({})

  const listReq1 = requests.find(r => r.url === 'user/getuserlist')
  assert.ok(listReq1)

  listReq1.success({
    data: {
      success: true,
      data: [
        { id: 10, name: '未填成绩但打卡全马', sex: 1, month_count: 200, month_times: 18, whole_total: 0, half_total: 0 },
        { id: 11, name: '半马打卡且驳回全马', sex: 2, month_count: 180, month_times: 15 },
        { id: 12, name: '第二页补全全马', sex: '2', month_count: 160, month_times: 12 },
        { id: 13, name: '未达半马跑友', sex: '1', month_count: 100, month_times: 10 },
        { id: 14, name: '队列五号半马', sex: 1, month_count: 80, month_times: 8 },
        { id: 15, name: '网络异常号', sex: 2, month_count: 60, month_times: 6 }
      ]
    }
  })

  // 排行榜首屏先渲染，且性别类型与首页一致
  assert.equal(page.data.dataList.length, 6)
  assert.equal(page.data.dataList[0].genderType, 'male')
  assert.equal(page.data.dataList[1].genderType, 'female')
  assert.equal(requests.filter(r => r.url === 'user/marathonsnum').length, 0)

  // 并发受控：首轮只发出 4 个 user/getsportlist (type: -1, page: 1) 请求
  const sportReqs = () => requests.filter(r => r.url === 'user/getsportlist')
  const findSportReq = (uid, pageNum) =>
    sportReqs().find(r => r.data.userId === uid && r.data.page === pageNum)

  assert.equal(sportReqs().length, 4)
  assert.deepEqual(sportReqs().map(r => ({
    userId: r.data.userId,
    type: r.data.type,
    page: r.data.page
  })), [
    { userId: 10, type: -1, page: 1 },
    { userId: 11, type: -1, page: 1 },
    { userId: 12, type: -1, page: 1 },
    { userId: 13, type: -1, page: 1 }
  ])

  // 10 号第 1 页即有 >=42km 打卡，直接确定全马并短路跳过第 2 页，同时释放第 5 号用户入队
  findSportReq(10, 1).success({
    data: {
      success: true,
      total: 20,
      page_total: 2,
      data: [{ distance: 21.1, state: 1 }, { distance: '42.195', state: 1 }]
    }
  })
  assert.equal(findSportReq(10, 2), undefined)
  assert.ok(findSportReq(14, 1))

  // 11 号第 1 页半马 22.5km，第 2 页只有 15km 有效及 43km 驳回(state=2)，最终保持半马
  findSportReq(11, 1).success({
    data: { success: true, page_total: 2, data: [{ distance: 22.5, state: 1 }] }
  })
  assert.ok(findSportReq(11, 2))
  findSportReq(11, 2).success({
    data: { success: true, page_total: 2, data: [{ distance: 15, state: 1 }, { distance: 43, state: 2 }] }
  })
  assert.ok(findSportReq(15, 1))

  // 12 号第 1 页 21km（待审核 state=0 也计入），第 2 页 42km，最终升级为全马且互斥关闭半马
  findSportReq(12, 1).success({
    data: { success: true, page_total: 2, data: [{ distance: 21, state: 0 }] }
  })
  findSportReq(12, 2).success({
    data: { success: true, page_total: 2, data: [{ distance: 42, state: 1 }] }
  })

  // 13 号最高 20.99km，无半/全马徽标
  findSportReq(13, 1).success({
    data: { success: true, page_total: 1, data: [{ distance: 20.99, state: 1 }] }
  })

  // 14 号队列第 1 页半马，15 号请求超时失败（不写入永久空缓存）
  findSportReq(14, 1).success({
    data: { success: true, page_total: 1, data: [{ distance: 21.0975, state: 1 }] }
  })
  findSportReq(15, 1).fail(new Error('timeout'))

  assert.equal(page.data.dataList[0].hasFullMarathon, true)
  assert.equal(page.data.dataList[0].hasHalfMarathon, false)
  assert.equal(page.data.dataList[1].hasFullMarathon, false)
  assert.equal(page.data.dataList[1].hasHalfMarathon, true)
  assert.equal(page.data.dataList[2].hasFullMarathon, true)
  assert.equal(page.data.dataList[2].hasHalfMarathon, false)
  assert.equal(page.data.dataList[3].hasFullMarathon, false)
  assert.equal(page.data.dataList[3].hasHalfMarathon, false)
  assert.equal(page.data.dataList[4].hasFullMarathon, false)
  assert.equal(page.data.dataList[4].hasHalfMarathon, true)
  assert.equal(page.data.dataList[5].hasFullMarathon, false)
  assert.equal(page.data.dataList[5].hasHalfMarathon, false)

  // 切换至“年跑量”Tab：已缓存的 10/11 直接展示；带手工成绩 whole_total=2 的 16 号仍须查打卡记录；15 号重试
  const reqsBeforeTab = sportReqs().length
  page.choose({ currentTarget: { dataset: { index: 1 } } })
  const listReq2 = requests.filter(r => r.url === 'user/getuserlist')[1]
  assert.ok(listReq2)

  listReq2.success({
    data: {
      success: true,
      data: [
        { id: 10, name: '未填成绩但打卡全马', sex: 1, year_count: 1200, year_times: 90 },
        { id: 11, name: '半马打卡且驳回全马', sex: 2, year_count: 900, year_times: 70 },
        { id: 16, name: '只填手工成绩无全马打卡', sex: 1, year_count: 800, year_times: 60, whole_total: 2, half_total: 3 },
        { id: 15, name: '网络异常号', sex: 2, year_count: 300, year_times: 30 }
      ]
    }
  })

  // 已缓存用户立即带上徽标，而 16 号即使带有 whole_total=2 也先按打卡未查询处理 (false/false)
  assert.equal(page.data.dataList[0].hasFullMarathon, true)
  assert.equal(page.data.dataList[0].hasHalfMarathon, false)
  assert.equal(page.data.dataList[1].hasHalfMarathon, true)
  assert.equal(page.data.dataList[2].hasFullMarathon, false)
  assert.equal(page.data.dataList[2].hasHalfMarathon, false)

  const afterTabReqs = sportReqs().slice(reqsBeforeTab)
  assert.deepEqual(afterTabReqs.map(r => r.data.userId), [16, 15])

  // 16 号真实打卡仅有 12km，不得因为 whole_total=2 获得全/半马徽标
  afterTabReqs[0].success({
    data: { success: true, page_total: 1, data: [{ distance: 12, state: 1 }] }
  })
  assert.equal(page.data.dataList[2].hasFullMarathon, false)
  assert.equal(page.data.dataList[2].hasHalfMarathon, false)

  // 页面卸载后迟到的响应不得再更新页面状态
  page.onUnload()
  afterTabReqs[1].success({
    data: { success: true, page_total: 1, data: [{ distance: 42.5, state: 1 }] }
  })
  assert.equal(page.data.dataList[3].hasFullMarathon, false)
  assert.equal(page.data.dataList[3].hasHalfMarathon, false)
  assert.equal(requests.filter(r => r.url === 'user/marathonsnum').length, 0)
})

test('memberdata page: 切换排序按钮时奔跑小人触发向右/向左跳跃与朝向切换', () => {
  const { page } = createMemberDataHarness(10)
  page.onLoad({})

  assert.equal(page.data.activeIndex, 0)
  assert.equal(page.data.runnerHopPhase, '')
  assert.equal(page.data.runnerDir, 'right')

  // 点击当前已激活 Tab 不触发跳跃
  page.choose({ currentTarget: { dataset: { index: 0 } } })
  assert.equal(page.data.runnerHopPhase, '')

  // 0 -> 2：向右跨按钮跳跃
  page.choose({ currentTarget: { dataset: { index: 2 } } })
  assert.equal(page.data.activeIndex, 2)
  assert.equal(page.data.runnerDir, 'right')
  assert.equal(page.data.runnerHopPhase, 'hop-a')

  // 2 -> 1：向左跨按钮跳跃，且交替动画阶段以重置 @keyframes
  page.choose({ currentTarget: { dataset: { index: 1 } } })
  assert.equal(page.data.activeIndex, 1)
  assert.equal(page.data.runnerDir, 'left')
  assert.equal(page.data.runnerHopPhase, 'hop-b')

  // 1 -> 2：再次向右跳跃并切回 hop-a
  page.choose({ currentTarget: { dataset: { index: 2 } } })
  assert.equal(page.data.activeIndex, 2)
  assert.equal(page.data.runnerDir, 'right')
  assert.equal(page.data.runnerHopPhase, 'hop-a')
})

test('memberdata page: 0 公里直接显示 -、0 次不显示跑步次数，月跑量保留两位小数，年/总跑量取整显示', () => {
  const { page, requests } = createMemberDataHarness(10)
  page.onLoad({})
  const monthReq = requests.find(r => r.url === 'user/getuserlist')
  monthReq.success({
    data: {
      success: true,
      data: [
        { id: 1, name: '数值零', month_count: 0, month_times: 0 },
        { id: 2, name: '字符串零', month_count: '0', month_times: '0' },
        { id: 3, name: '小数零', month_count: '0.00', month_times: 0 },
        { id: 4, name: '正常跑量', month_count: 12.5, month_times: 2 },
        { id: 5, name: '缺失跑量', month_count: null, month_times: 0 }
      ]
    }
  })

  assert.equal(page.data.dataList[0].displayDistance, '-')
  assert.equal(page.data.dataList[1].displayDistance, '-')
  assert.equal(page.data.dataList[2].displayDistance, '-')
  assert.equal(page.data.dataList[3].displayDistance, '12.50')
  assert.equal(page.data.dataList[4].displayDistance, '—')

  assert.equal(page.data.dataList[0].showRunCount, false)
  assert.equal(page.data.dataList[1].showRunCount, false)
  assert.equal(page.data.dataList[2].showRunCount, false)
  assert.equal(page.data.dataList[3].showRunCount, true)
  assert.equal(page.data.dataList[4].showRunCount, false)

  // 切换至“年跑量”Tab：取整显示，不要小数位
  page.choose({ currentTarget: { dataset: { index: 1 } } })
  const yearReq = requests.filter(r => r.url === 'user/getuserlist')[1]
  yearReq.success({
    data: {
      success: true,
      data: [
        { id: 1, name: '年零跑量', year_count: 0, year_times: 0 },
        { id: 2, name: '不足半公里', year_count: '0.2', year_times: 1 },
        { id: 3, name: '四舍五入进位', year_count: 1234.56, year_times: 80 },
        { id: 4, name: '四舍五入舍去', year_count: '800.40', year_times: 50 },
        { id: 5, name: '缺失年跑量', year_count: undefined, year_times: 0 }
      ]
    }
  })

  assert.equal(page.data.dataList[0].displayDistance, '-')
  assert.equal(page.data.dataList[1].displayDistance, '-')
  assert.equal(page.data.dataList[2].displayDistance, '1235')
  assert.equal(page.data.dataList[3].displayDistance, '800')
  assert.equal(page.data.dataList[4].displayDistance, '—')

  // 切换至“总跑量”Tab：取整显示，不要小数位
  page.choose({ currentTarget: { dataset: { index: 2 } } })
  const totalReq = requests.filter(r => r.url === 'user/getuserlist')[2]
  totalReq.success({
    data: {
      success: true,
      data: [
        { id: 1, name: '总零跑量', total: '0.00', sport_times: 0 },
        { id: 2, name: '总跑量舍去', total: 5678.49, sport_times: 300 },
        { id: 3, name: '总跑量进位', total: '999.5', sport_times: 99 },
        { id: 4, name: '大于半公里', total: 0.6, sport_times: 1 }
      ]
    }
  })

  assert.equal(page.data.dataList[0].displayDistance, '-')
  assert.equal(page.data.dataList[1].displayDistance, '5678')
  assert.equal(page.data.dataList[2].displayDistance, '1000')
  assert.equal(page.data.dataList[3].displayDistance, '1')
})

for (const sex of [1, '1', 2, '2']) {
  test(`排行榜账户 sex=${JSON.stringify(sex)} (${typeof sex}) 选择对应小人并在切榜后保留`, () => {
    const { page, requests } = createMemberDataHarness()
    const isFemale = Number(sex) === 2
    page.onLoad({})
    page.onShow()
    requests.find(r => r.url === 'user/get').success({
      data: { success: true, data: { sex } }
    })
    assert.equal(page.data.isFemaleRunner, isFemale)

    for (const index of [2, 1, 0]) {
      page.choose({ currentTarget: { dataset: { index } } })
      assert.equal(page.data.activeIndex, index)
      const ranking = requests.filter(r => r.url === 'user/getuserlist').at(-1)
      assert.equal(ranking.data.sort, [3, 4, 5][index])
      // 榜单成员的性别不得覆盖当前账户的小人。
      ranking.success({
        data: { success: true, data: [{ id: 20, sex: isFemale ? 1 : 2 }] }
      })
      assert.equal(page.data.isFemaleRunner, isFemale)
    }
    assert.equal(requests.filter(r => r.url === 'user/get').length, 1)
  })
}

test('榜单作为主菜单首次打开即使用首页指定的年榜，并更新底部菜单', () => {
  const { page, requests, app, tabbarCalls, navigationCalls } = createMemberDataHarness()
  app.globalData.rankingEntryType = 'year'
  page.onLoad({})
  assert.equal(page.data.activeIndex, 1)
  assert.equal(requests.find(r => r.url === 'user/getuserlist').data.sort, 4)
  page.onShow()
  assert.equal(app.globalData.rankingEntryType, undefined)
  assert.equal(requests.filter(r => r.url === 'user/getuserlist').length, 1)
  assert.equal(tabbarCalls.length, 1)
  page.openMyPage()
  assert.equal(navigationCalls.at(-1), '/pages/mydata/mydata')
})

test('缓存中的榜单消费首页选榜指令，直接返回菜单时保留当前榜单', () => {
  const { page, requests, app } = createMemberDataHarness()
  page.onLoad({})
  app.globalData.rankingEntryType = 'total'
  page.onShow()
  assert.equal(page.data.activeIndex, 2)
  assert.equal(requests.filter(r => r.url === 'user/getuserlist').at(-1).data.sort, 5)
  assert.equal(app.globalData.rankingEntryType, undefined)
  page.choose({ currentTarget: { dataset: { index: 1 } } })
  const requestCount = requests.filter(r => r.url === 'user/getuserlist').length
  page.onShow()
  assert.equal(page.data.activeIndex, 1)
  assert.equal(requests.filter(r => r.url === 'user/getuserlist').length, requestCount)
  app.globalData.rankingEntryType = 'invalid'
  page.onShow()
  assert.equal(page.data.activeIndex, 1)
  assert.equal(app.globalData.rankingEntryType, undefined)
})

test('排行榜小人跟随当前账户设置，忽略上个账户迟到的资料', () => {
  const { page, requests, app } = createMemberDataHarness()
  const profile = sex => ({ data: { success: true, data: { sex } } })
  page.onLoad({})
  page.onShow()
  const first = requests.find(r => r.url === 'user/get')
  first.success(profile('2'))
  assert.equal(page.data.isFemaleRunner, true)
  page.onShow()
  const pending = requests.at(-1)
  app.globalData.userId = 20
  page.onShow()
  assert.equal(page.data.isFemaleRunner, false)
  requests.find(r => r.url === 'user/get' && r.data.id === 20).success(profile(1))
  pending.success(profile(2))
  assert.equal(page.data.isFemaleRunner, false)
})

test('女性账户跨榜保留女生小人，同账号修改性别后返回会更新，卸载后不再更新', () => {
  const { page, requests } = createMemberDataHarness()
  const profile = sex => ({ data: { success: true, data: { sex } } })
  page.onLoad({})
  page.onShow()
  requests.filter(r => r.url === 'user/get').at(-1).success(profile(2))
  assert.equal(page.data.isFemaleRunner, true)
  page.choose({ currentTarget: { dataset: { index: 1 } } })
  page.choose({ currentTarget: { dataset: { index: 2 } } })
  assert.equal(page.data.isFemaleRunner, true)

  page.onShow()
  requests.filter(r => r.url === 'user/get').at(-1).success(profile(1))
  assert.equal(page.data.isFemaleRunner, false)
  page.onShow()
  requests.filter(r => r.url === 'user/get').at(-1).success(profile('2'))
  assert.equal(page.data.isFemaleRunner, true)

  page.onShow()
  const pending = requests.filter(r => r.url === 'user/get').at(-1)
  page.onUnload()
  pending.success(profile(1))
  assert.equal(page.data.isFemaleRunner, true)
})

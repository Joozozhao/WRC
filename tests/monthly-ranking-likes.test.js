const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const rootDir = path.resolve(__dirname, '..')
const likesLib = require(path.join(rootDir, 'utils/monthly-ranking-likes.js'))
const pageJsPath = path.join(rootDir, 'pages/memberdata/memberdata.js')
const pageWxmlPath = path.join(rootDir, 'pages/memberdata/memberdata.wxml')
const pageWxssPath = path.join(rootDir, 'pages/memberdata/memberdata.wxss')

const pageSource = fs.readFileSync(pageJsPath, 'utf8')
const wxmlSource = fs.readFileSync(pageWxmlPath, 'utf8')
const wxssSource = fs.readFileSync(pageWxssPath, 'utf8')

function createMemoryWx(initialStorage = {}, options = {}) {
  const storage = Object.assign({}, initialStorage)
  const toasts = []
  const modals = []
  const switchTabs = []
  return {
    storage,
    toasts,
    modals,
    switchTabs,
    wx: {
      getStorageSync: key => (Object.prototype.hasOwnProperty.call(storage, key) ? storage[key] : ''),
      setStorageSync: (key, val) => { storage[key] = val },
      showToast: opts => toasts.push(opts),
      showModal: opts => {
        modals.push(opts)
        if (options.autoConfirmModal && opts && typeof opts.success === 'function') {
          opts.success({ confirm: true, cancel: false })
        }
      },
      switchTab: opts => switchTabs.push(opts.url),
      navigateTo: () => {},
      hideTabBar: () => {},
      login: opts => {
        if (options.loginCode === false) {
          if (opts && typeof opts.fail === 'function') opts.fail({ errMsg: 'login:fail' })
          return
        }
        if (opts && typeof opts.success === 'function') {
          opts.success({ code: options.loginCode || 'wx-code-123' })
        }
      }
    }
  }
}

function createMemberDataHarness(userId = 10, options = {}) {
  const requests = []
  const timers = []
  let config
  const memory = createMemoryWx(options.storage || {}, options)
  const app = { globalData: { userId, openId: 'oid-' + userId }, editTabbar: () => {} }
  const customLikeService = options.likeService || null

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
      if (name === '../../utils/monthly-ranking-likes.js') {
        if (customLikeService) {
          return Object.assign({}, likesLib, {
            createService: () => customLikeService
          })
        }
        return likesLib
      }
      if (name === '../../utils/page-motion.js') return () => {}
      return require(path.resolve(path.dirname(pageJsPath), name))
    },
    wx: memory.wx,
    console,
    Math,
    Number,
    String,
    Array,
    Object,
    JSON,
    Boolean,
    Promise,
    Date,
    setTimeout: (fn, ms) => {
      const entry = { fn, ms, cleared: false }
      timers.push(entry)
      return entry
    },
    clearTimeout: entry => {
      if (entry) entry.cleared = true
    }
  }

  vm.runInNewContext(pageSource, sandbox, { filename: pageJsPath })
  const page = Object.assign({}, config, {
    data: JSON.parse(JSON.stringify(config.data)),
    setData(patch, cb) {
      Object.assign(this.data, patch)
      if (typeof cb === 'function') cb()
    }
  })

  return { page, requests, app, memory, timers }
}

test('monthly-ranking-likes WXML/WXSS 与图标资源完整，点赞在公里数左侧且移除地区徽标并支持撒花', () => {
  const iconDefault = path.join(rootDir, 'images/redesign/thumb-up.svg')
  const iconActive = path.join(rootDir, 'images/redesign/thumb-up-active.svg')
  assert.ok(fs.existsSync(iconDefault), '缺少未点赞 SVG 图标')
  assert.ok(fs.existsSync(iconActive), '缺少已点赞 SVG 图标')
  assert.match(fs.readFileSync(iconDefault, 'utf8'), /<svg[\s\S]*<\/svg>/)
  assert.match(fs.readFileSync(iconActive, 'utf8'), /<svg[\s\S]*<\/svg>/)

  // 榜单不再渲染地区标记
  assert.equal(wxmlSource.includes('regionLabel'), false)
  assert.equal(wxmlSource.includes('profile-region-badge'), false)

  // 仅月跑量且满足 showLike 条件时展示，放在 .runner-right 中 .runner-result 前方，内置撒花粒子层且使用 catchtap
  assert.match(wxmlSource, /<view class="runner-right \{\{activeIndex === 0 \? 'is-month' : ''\}\}">[\s\S]*<view wx:if="\{\{activeIndex === 0 && item\.showLike\}\}" class="runner-like-wrap">[\s\S]*like-confetti-layer[\s\S]*class="runner-like-btn[\s\S]*catchtap="onLikeTap"[\s\S]*<\/view>[\s\S]*<view class="runner-result">/)
  assert.ok(wxmlSource.includes('/images/redesign/thumb-up-active.svg'))
  assert.ok(wxmlSource.includes('/images/redesign/thumb-up.svg'))

  // 无框样式：无边框、透明背景、无阴影
  assert.match(wxssSource, /\.runner-right\s*\{[^}]*flex-direction:\s*row;[^}]*align-items:\s*center;/)
  assert.match(wxssSource, /\.runner-like-btn\s*\{[^}]*border:\s*none;[^}]*background:\s*transparent;[^}]*box-shadow:\s*none;/)
  assert.match(wxssSource, /\.runner-like-btn\.is-liked\s*\{/)
  assert.match(wxssSource, /\.runner-like-btn\.is-self\s*\{/)
  assert.match(wxssSource, /\.runner-like-btn\.is-preserved\s*\{/)
  assert.match(wxssSource, /\.like-confetti-layer\s*\{/)
  assert.match(wxssSource, /\.like-burst-ring\s*\{/)
  assert.match(wxssSource, /@keyframes\s+runnerLikePopA/)
  assert.match(wxssSource, /@keyframes\s+confettiP1/)
  assert.match(wxssSource, /@keyframes\s+confettiP10/)
})

test('resolveRowLikeState: 仅月榜有跑量前三可赞，0 跑量与本人 0 赞隐藏，掉出前三保留只读赞', () => {
  // 非月榜全部隐藏
  assert.equal(likesLib.resolveRowLikeState({
    isMonthRanking: false, hasRunDistance: true, rank: 1, isMe: false, likeCount: 5, likedToday: false
  }).showLike, false)

  // 无跑量（0 公里）即使在前三也不显示赞
  assert.deepEqual(likesLib.resolveRowLikeState({
    isMonthRanking: true, hasRunDistance: false, rank: 2, isMe: false, likeCount: 0, likedToday: false
  }), {
    likeCount: 0, likedToday: false, isTopThree: true, showLike: false, canLike: false, likePreserved: false
  })

  // 前三名别人未赞：显示且可点
  assert.deepEqual(likesLib.resolveRowLikeState({
    isMonthRanking: true, hasRunDistance: true, rank: 3, isMe: false, likeCount: 0, likedToday: false
  }), {
    likeCount: 0, likedToday: false, isTopThree: true, showLike: true, canLike: true, likePreserved: false
  })

  // 前三名本人 0 赞：隐藏；>0 赞：只读显示
  assert.equal(likesLib.resolveRowLikeState({
    isMonthRanking: true, hasRunDistance: true, rank: 1, isMe: true, likeCount: 0, likedToday: false
  }).showLike, false)
  assert.deepEqual(likesLib.resolveRowLikeState({
    isMonthRanking: true, hasRunDistance: true, rank: 1, isMe: true, likeCount: 4, likedToday: false
  }), {
    likeCount: 4, likedToday: false, isTopThree: true, showLike: true, canLike: false, likePreserved: false
  })

  // 第 4 名及以后：0 赞隐藏；>0 赞（曾进前三）保留只读展示
  assert.equal(likesLib.resolveRowLikeState({
    isMonthRanking: true, hasRunDistance: true, rank: 4, isMe: false, likeCount: 0, likedToday: false
  }).showLike, false)
  assert.deepEqual(likesLib.resolveRowLikeState({
    isMonthRanking: true, hasRunDistance: true, rank: 4, isMe: false, likeCount: 5, likedToday: false
  }), {
    likeCount: 5, likedToday: false, isTopThree: false, showLike: true, canLike: false, likePreserved: true
  })
})

test('monthly-ranking-likes service: 预览模式支持每日限赞 1 次、禁止自赞、跨天解锁与跨月清零', async () => {
  let currentNow = new Date(2026, 11, 2, 10, 0, 0) // 2026-12-02
  const mem = createMemoryWx()
  const service = likesLib.createService({
    config: { enabled: false },
    wxApi: mem.wx,
    now: () => currentNow
  })

  // 未登录不可点赞
  await assert.rejects(
    () => service.likeRunner({ userId: 0, targetUserId: 21 }),
    err => err.code === 'LOGIN_REQUIRED'
  )

  // 不允许给自己点赞
  await assert.rejects(
    () => service.likeRunner({ userId: 10, targetUserId: 10 }),
    err => err.code === 'SELF_LIKE_NOT_ALLOWED'
  )

  // 当天首次点赞成功
  const first = await service.likeRunner({ userId: 10, targetUserId: 21 })
  assert.equal(first.monthKey, '2026-12')
  assert.equal(first.dayKey, '2026-12-02')
  assert.equal(first.likeCount, 1)
  assert.equal(first.likedToday, true)

  // 同一天再次给同一跑友点赞被拦截
  await assert.rejects(
    () => service.likeRunner({ userId: 10, targetUserId: 21 }),
    err => err.code === 'ALREADY_LIKED_TODAY' && err.likeCount === 1
  )

  // 另一位登录用户（20 号）同一天可以给 21 号点赞，计数累加到 2
  const fromOtherUser = await service.likeRunner({ userId: 20, targetUserId: 21 })
  assert.equal(fromOtherUser.likeCount, 2)

  // 跨天（2026-12-03）：10 号解锁可再次点赞，月累计数变为 3
  currentNow = new Date(2026, 11, 3, 9, 0, 0)
  const summaryNextDay = await service.loadSummary({ userId: 10, targetIds: [21, 10] })
  assert.equal(summaryNextDay.byTargetId['21'].likeCount, 2)
  assert.equal(summaryNextDay.byTargetId['21'].likedToday, false)

  const secondDayLike = await service.likeRunner({ userId: 10, targetUserId: 21 })
  assert.equal(secondDayLike.likeCount, 3)
  assert.equal(secondDayLike.likedToday, true)

  // 跨月（2027-01-01）：自动开启新月计数，从 0 重新开始
  currentNow = new Date(2027, 0, 1, 8, 0, 0)
  const nextMonthSummary = await service.loadSummary({ userId: 10, targetIds: [21] })
  assert.equal(nextMonthSummary.monthKey, '2027-01')
  assert.equal(nextMonthSummary.byTargetId['21'].likeCount, 0)
  assert.equal(nextMonthSummary.byTargetId['21'].likedToday, false)
})

test('monthly-ranking-likes service: 服务端模式携带 wx.login code 请求并处理错误响应', async () => {
  const requests = []
  const mem = createMemoryWx({}, { loginCode: 'code-xyz' })
  const service = likesLib.createService({
    config: {
      enabled: true,
      summaryEndpoint: 'user/getmonthlikes',
      likeEndpoint: 'user/likerank'
    },
    wxApi: mem.wx,
    now: () => new Date(2026, 11, 2, 12, 0, 0),
    request: (url, method, data, msg, success, fail) => {
      requests.push({ url, method, data, success, fail })
      if (url === 'user/getmonthlikes') {
        success({
          statusCode: 200,
          data: {
            success: true,
            data: {
              items: [
                { user_id: 21, like_count: 8, liked_today: false },
                { user_id: 23, like_count: 15, liked_today: true }
              ]
            }
          }
        })
      } else if (url === 'user/likerank') {
        success({
          statusCode: 200,
          data: {
            success: true,
            data: { like_count: 9, liked_today: true }
          }
        })
      }
    }
  })

  const summary = await service.loadSummary({ userId: 10, targetIds: [21, 23, 25] })
  assert.equal(requests[0].url, 'user/getmonthlikes')
  assert.equal(requests[0].data.targetIds, '21,23,25')
  assert.equal(requests[0].data.month, '2026-12')
  assert.deepEqual(summary.byTargetId['21'], { likeCount: 8, likedToday: false })
  assert.deepEqual(summary.byTargetId['23'], { likeCount: 15, likedToday: true })
  assert.deepEqual(summary.byTargetId['25'], { likeCount: 0, likedToday: false })

  const res = await service.likeRunner({ userId: 10, targetUserId: 21 })
  assert.equal(requests[1].url, 'user/likerank')
  assert.equal(requests[1].data.code, 'code-xyz')
  assert.equal(requests[1].data.targetUserId, '21')
  assert.equal(res.likeCount, 9)
  assert.equal(res.likedToday, true)
})

test('memberdata page: 月榜点赞交互、禁自赞、访客引导登录、切榜隔离与错误回滚', async () => {
  const now = new Date(2026, 11, 2, 15, 0, 0)
  const memPre = createMemoryWx({}, { autoConfirmModal: true })
  const previewService = likesLib.createService({
    config: { enabled: false },
    wxApi: memPre.wx,
    now: () => now
  })

  // 1) 访客状态点击点赞 -> 弹窗提示去登录并跳转我的页
  const guestHarness = createMemberDataHarness(0, {
    likeService: previewService,
    autoConfirmModal: true
  })
  guestHarness.page.onLoad({})
  guestHarness.requests.find(r => r.url === 'user/getuserlist').success({
    data: {
      success: true,
      data: [{ id: 21, name: '程传雷', month_count: 82.8, month_times: 9 }]
    }
  })
  guestHarness.page.onLikeTap({ currentTarget: { dataset: { id: 21 } } })
  assert.equal(guestHarness.memory.modals.length, 1)
  assert.match(guestHarness.memory.modals[0].content, /登录/)
  assert.equal(guestHarness.memory.switchTabs.at(-1), '/pages/mydata/mydata')

  // 2) 已登录用户（10 号）在月榜点赞别人、前三 0 跑量隐藏、本人 0 赞隐藏、掉出前三保留只读赞
  const loggedHarness = createMemberDataHarness(10, { likeService: previewService })
  loggedHarness.page.onLoad({})
  loggedHarness.requests.find(r => r.url === 'user/getuserlist').success({
    data: {
      success: true,
      data: [
        { id: 10, name: '我自己', month_count: 90, month_times: 10 },
        { id: 21, name: '程传雷', month_count: 82.8, month_times: 9 },
        { id: 22, name: '零跑量第三', month_count: 0, month_times: 0 },
        { id: 23, name: '第四名无赞', month_count: 60, month_times: 6 }
      ]
    }
  })

  // 本人 0 赞不显示；第 3 名 0 跑量不显示；第 4 名 0 赞不显示
  assert.equal(loggedHarness.page.data.dataList[0].showLike, false)
  assert.equal(loggedHarness.page.data.dataList[1].showLike, true)
  assert.equal(loggedHarness.page.data.dataList[1].canLike, true)
  assert.equal(loggedHarness.page.data.dataList[2].showLike, false)
  assert.equal(loggedHarness.page.data.dataList[3].showLike, false)

  // 点 21 号：计数变为 1，likedToday 为 true，触发 pop 与撒花动效，随后定时器自动收尾
  await loggedHarness.page.onLikeTap({ currentTarget: { dataset: { id: 21 } } })
  assert.equal(loggedHarness.page.data.dataList[1].likeCount, 1)
  assert.equal(loggedHarness.page.data.dataList[1].likedToday, true)
  assert.equal(loggedHarness.page.data.dataList[1].canLike, false)
  assert.equal(loggedHarness.page.data.dataList[1].likePopPhase, 'a')
  assert.equal(loggedHarness.page.data.dataList[1].likeBurstActive, true)
  const burstTimer = loggedHarness.timers.find(t => !t.cleared && t.ms === 860)
  assert.ok(burstTimer)
  burstTimer.fn()
  assert.equal(loggedHarness.page.data.dataList[1].likeBurstActive, false)

  // 同日再次点击 21 号：阻止并提示
  loggedHarness.page.onLikeTap({ currentTarget: { dataset: { id: 21 } } })
  assert.equal(loggedHarness.page.data.dataList[1].likeCount, 1)
  assert.equal(loggedHarness.memory.toasts.at(-1).title, '今天已经点过赞了')

  // 切换至年榜后再切回月榜，假设 21 号已从第 2 名掉到第 4 名：仍保留显示 1 赞（只读态），且他人不能对第 4 名新增点赞
  loggedHarness.page.choose({ currentTarget: { dataset: { index: 1 } } })
  loggedHarness.requests.filter(r => r.url === 'user/getuserlist')[1].success({
    data: { success: true, data: [{ id: 21, name: '程传雷', year_count: 1000, year_times: 80 }] }
  })
  assert.equal(loggedHarness.page.data.activeIndex, 1)
  assert.equal(loggedHarness.page.data.dataList[0].showLike, false)
  // 年榜不触发点赞
  assert.equal(loggedHarness.page.onLikeTap({ currentTarget: { dataset: { id: 21 } } }), undefined)

  // 另一用户（30 号）登录查看月榜：21 号已掉到第 4 名，保留显示 1 赞且不可再点
  loggedHarness.app.globalData.userId = 30
  loggedHarness.page.onShow()
  loggedHarness.page.choose({ currentTarget: { dataset: { index: 0 } } })
  loggedHarness.requests.filter(r => r.url === 'user/getuserlist').at(-1).success({
    data: {
      success: true,
      data: [
        { id: 10, name: '我自己', month_count: 120, month_times: 12 },
        { id: 24, name: '新第二', month_count: 110, month_times: 11 },
        { id: 25, name: '新第三', month_count: 100, month_times: 10 },
        { id: 21, name: '程传雷', month_count: 82.8, month_times: 9 }
      ]
    }
  })
  const droppedRunner = loggedHarness.page.data.dataList[3]
  assert.equal(droppedRunner.rank, 4)
  assert.equal(droppedRunner.likeCount, 1)
  assert.equal(droppedRunner.showLike, true)
  assert.equal(droppedRunner.likePreserved, true)
  assert.equal(droppedRunner.canLike, false)
  loggedHarness.page.onLikeTap({ currentTarget: { dataset: { id: 21 } } })
  assert.equal(droppedRunner.likeCount, 1)
  assert.equal(loggedHarness.memory.toasts.at(-1).title, '仅前三名可点赞，已保留其本月获赞')

  // 若本人（30 号）自己掉出前三但此前已收过 1 赞，会保留显示自己的只读赞，点击提示不能给自己点赞
  await previewService.likeRunner({ userId: 10, targetUserId: 30, rank: 2, hasRunDistance: true })
  loggedHarness.requests.filter(r => r.url === 'user/getuserlist').at(-1)
  loggedHarness.page.refreshMonthlyLikes()
  // 给 30 号也模拟在榜且掉出前三
  loggedHarness.app.globalData.userId = 30
  loggedHarness.page.choose({ currentTarget: { dataset: { index: 1 } } })
  loggedHarness.requests.filter(r => r.url === 'user/getuserlist').at(-1).success({ data: { success: true, data: [] } })
  loggedHarness.page.choose({ currentTarget: { dataset: { index: 0 } } })
  loggedHarness.requests.filter(r => r.url === 'user/getuserlist').at(-1).success({
    data: {
      success: true,
      data: [
        { id: 10, name: '一', month_count: 120, month_times: 12 },
        { id: 24, name: '二', month_count: 110, month_times: 11 },
        { id: 25, name: '三', month_count: 100, month_times: 10 },
        { id: 30, name: '掉出前三的自己', month_count: 70, month_times: 7 }
      ]
    }
  })
  assert.equal(loggedHarness.page.data.dataList[3].isMe, true)
  assert.equal(loggedHarness.page.data.dataList[3].likeCount, 1)
  assert.equal(loggedHarness.page.data.dataList[3].showLike, true)
  loggedHarness.page.onLikeTap({ currentTarget: { dataset: { id: 30 } } })
  assert.equal(loggedHarness.memory.toasts.at(-1).title, '不能给自己点赞')

  // 3) 服务端模式网络失败时回滚乐观更新并弹出错误提示
  let rejectLike
  const failingServerService = {
    isServerEnabled: () => true,
    getCachedSummary: () => ({ byTargetId: { '21': { likeCount: 4, likedToday: false } } }),
    loadSummary: () => Promise.resolve({ byTargetId: { '21': { likeCount: 4, likedToday: false } } }),
    likeRunner: () => new Promise((_, reject) => { rejectLike = reject })
  }
  const failHarness = createMemberDataHarness(10, { likeService: failingServerService })
  failHarness.page.onLoad({})
  failHarness.requests.find(r => r.url === 'user/getuserlist').success({
    data: { success: true, data: [{ id: 21, name: '程传雷', month_count: 82.8, month_times: 9 }] }
  })
  const tapPromise = failHarness.page.onLikeTap({ currentTarget: { dataset: { id: 21 } } })
  // 乐观态先展示 5 与已赞
  assert.equal(failHarness.page.data.dataList[0].likeCount, 5)
  assert.equal(failHarness.page.data.dataList[0].likedToday, true)
  rejectLike(Object.assign(new Error('网络连接失败，请稍后重试'), { code: 'NETWORK_ERROR' }))
  await tapPromise
  // 失败后精确回滚到 4 与未赞，同时终止撒花动效
  assert.equal(failHarness.page.data.dataList[0].likeCount, 4)
  assert.equal(failHarness.page.data.dataList[0].likedToday, false)
  assert.equal(failHarness.page.data.dataList[0].likeBurstActive, false)
  assert.equal(failHarness.memory.toasts.at(-1).title, '网络连接失败，请稍后重试')
})

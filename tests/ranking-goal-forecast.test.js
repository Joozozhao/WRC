const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const rootDir = path.resolve(__dirname, '..')
const forecast = require(path.join(rootDir, 'utils/ranking-goal-forecast.js'))
const pageJsPath = path.join(rootDir, 'pages/memberdata/memberdata.js')
const pageWxmlPath = path.join(rootDir, 'pages/memberdata/memberdata.wxml')
const pageWxssPath = path.join(rootDir, 'pages/memberdata/memberdata.wxss')

const pageSource = fs.readFileSync(pageJsPath, 'utf8')
const wxmlSource = fs.readFileSync(pageWxmlPath, 'utf8')
const wxssSource = fs.readFileSync(pageWxssPath, 'utf8')

function createMemberDataHarness(userId = 10) {
  const requests = []
  const timers = []
  let config
  const app = { globalData: { userId, openId: 'oid-' + userId }, editTabbar: () => {} }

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
      if (name === '../../utils/page-motion.js') return () => {}
      return require(path.resolve(path.dirname(pageJsPath), name))
    },
    wx: {
      getStorageSync: key => (key === 'openId' ? app.globalData.openId : ''),
      switchTab: () => {},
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

  return { page, requests, app, timers }
}

test('ranking-goal-forecast: 全空返回 null，数字解析与里程碑阶梯准确', () => {
  assert.equal(forecast.parseNonNegativeNumber(null), null)
  assert.equal(forecast.parseNonNegativeNumber(''), null)
  assert.equal(forecast.parseNonNegativeNumber(-5), null)
  assert.equal(forecast.parseNonNegativeNumber(false), null)
  assert.equal(forecast.parseNonNegativeNumber('0'), 0)
  assert.equal(forecast.parseNonNegativeNumber('42.5'), 42.5)

  assert.equal(forecast.buildRankingGoalForecasts({}), null)
  assert.equal(forecast.buildRankingGoalForecasts({ monthKm: null, yearKm: null, totalKm: null }), null)

  assert.equal(forecast.nextTotalMilestone(0), 50)
  assert.equal(forecast.nextTotalMilestone(49), 50)
  assert.equal(forecast.nextTotalMilestone(50), 100)
  assert.equal(forecast.nextTotalMilestone(99.8), 100)
  assert.equal(forecast.nextTotalMilestone(100), 200)
  assert.equal(forecast.nextTotalMilestone(2340), 2500)
  assert.equal(forecast.nextTotalMilestone(10000), 12000)
  assert.equal(forecast.nextTotalMilestone(20000), 25000)

  assert.equal(forecast.formatCompactKm(120), '120')
  assert.equal(forecast.formatCompactKm(120000), '12万')
  assert.equal(forecast.formatGroupedKm(1227, 0), '1,227')
  assert.equal(forecast.formatGroupedKm(108, 1), '108.0')
})

test('ranking-goal-forecast: 正常月中节奏、月初防脉冲、月末收官与起步目标计算', () => {
  // 2026-11-27，稳定跑者：本月 108km，本年 1108km，累计 2340km
  const steady = forecast.buildRankingGoalForecasts(
    { monthKm: 108, yearKm: 1108, totalKm: 2340, yearFallbackDone: true },
    new Date(2026, 10, 27, 12, 0, 0)
  )
  assert.equal(steady.length, 3)
  assert.deepEqual(steady.map(s => s.key), ['month', 'year', 'total'])
  assert.deepEqual(steady.map(s => s.theme), ['month', 'year', 'total'])
  assert.equal(steady[0].targetKm, 120)
  assert.equal(steady[0].progressPct, 90)
  assert.equal(steady[0].heroValueText, '120')
  assert.equal(steady[0].heroCurrentText, '已跑 108.0 km')
  assert.equal(steady[0].heroHintText, '按近期节奏月底预计')
  assert.match(steady[0].summaryText, /已跑 108\.0 km.*月底预计 120 km/)
  assert.equal(steady[1].targetKm, 1227)
  assert.equal(steady[1].heroValueText, '1,227')
  assert.equal(steady[1].heroCurrentText, '今年已跑 1,108 km')
  assert.equal(steady[1].heroHintText, '按今年节奏年底预计')
  assert.match(steady[1].summaryText, /今年已跑 1,108 km.*年底预计 1,227 km/)
  assert.equal(steady[2].targetKm, 2500)
  assert.equal(steady[2].heroValueText, '2,500')
  assert.equal(steady[2].heroCurrentText, '累计 2,340 km')
  assert.equal(steady[2].heroHintText, '还差 160 km · 约 2 个月')
  assert.match(steady[2].summaryText, /距 2,500 km 里程碑还差 160 km（约 2 个月）/)

  const nearMilestone = forecast.buildRankingGoalForecasts(
    { monthKm: 108, yearKm: 1108, totalKm: 2420, yearFallbackDone: true },
    new Date(2026, 10, 27, 12, 0, 0)
  )
  assert.match(nearMilestone[2].heroHintText, /还差 80 km · 约 \d+ 天/)
  assert.match(nearMilestone[2].summaryText, /距 2,500 km 里程碑还差 80 km（预计约 \d+ 天）/)

  // 11 月 1 日刚跑完半马 21.1km，前 10 个月均 90km/月 -> 历史基线抑制单日放大到 633km
  const day1WithHistory = forecast.buildRankingGoalForecasts(
    { monthKm: 21.1, yearKm: 921.1, totalKm: 1500, yearFallbackDone: true },
    new Date(2026, 10, 1, 9, 0, 0)
  )
  assert.ok(day1WithHistory[0].targetKm < 150)
  assert.ok(day1WithHistory[0].targetKm >= 100)

  // 无历史基线、月初仅 1 天跑了 21.1km -> 5 天平滑 + 4x 封顶 (= 84km)
  const day1NoHistory = forecast.buildRankingGoalForecasts(
    { monthKm: 21.1, yearKm: null, totalKm: 21.1, yearFallbackDone: true },
    new Date(2026, 10, 1, 9, 0, 0)
  )
  assert.equal(day1NoHistory[0].targetKm, 84)

  // 月初本月 0km 但年内有基线
  const earlyZeroWithYear = forecast.buildRankingGoalForecasts(
    { monthKm: 0, yearKm: 1000, totalKm: 1000, yearFallbackDone: true },
    new Date(2026, 10, 2, 9, 0, 0)
  )
  assert.equal(earlyZeroWithYear[0].isStarter, false)
  assert.equal(earlyZeroWithYear[0].targetKm, 87)

  // 月末最后一天 -> 100% 收官
  const monthEnd = forecast.buildRankingGoalForecasts(
    { monthKm: 120, yearKm: 1120, totalKm: 2000, yearFallbackDone: true },
    new Date(2026, 10, 30, 20, 0, 0)
  )
  assert.equal(monthEnd[0].progressPct, 100)
  assert.match(monthEnd[0].summaryText, /本月收官达成 100%/)

  // 年跑量尚未拉取完（yearFallbackDone=false）时，年预测先显示待定占位
  const pendingYear = forecast.buildRankingGoalForecasts(
    { monthKm: 50, yearKm: null, totalKm: 500, yearFallbackDone: false },
    new Date(2026, 10, 15, 10, 0, 0)
  )
  assert.equal(pendingYear[1].isPending, true)
  assert.equal(pendingYear[1].valueText, '—')
  assert.equal(pendingYear[1].heroValueText, '—')
  assert.equal(pendingYear[1].heroCurrentText, '正在同步今年跑量')

  // 零公里起步账号
  const starter = forecast.buildRankingGoalForecasts(
    { monthKm: 0, yearKm: 0, totalKm: 0, yearFallbackDone: true },
    new Date(2026, 10, 15, 10, 0, 0)
  )
  assert.equal(starter[0].targetKm, 30)
  assert.equal(starter[0].isStarter, true)
  assert.equal(starter[0].heroHintText, '先定 30 km 小目标')
  assert.equal(starter[1].targetKm, 300)
  assert.equal(starter[1].isStarter, true)
  assert.equal(starter[2].targetKm, 100)
  assert.equal(starter[2].isStarter, true)
  assert.equal(starter[2].heroHintText, '向首个 100 km 出发')

  // 往年跑过 >= 500km 但今年尚未开跑 -> 年度起步线 500km
  const veteranZeroYear = forecast.buildRankingGoalForecasts(
    { monthKm: 0, yearKm: 0, totalKm: 820, yearFallbackDone: true },
    new Date(2026, 1, 10, 10, 0, 0)
  )
  assert.equal(veteranZeroYear[1].targetKm, 500)
  assert.equal(veteranZeroYear[1].isStarter, true)
})

test('memberdata page: 个人目标测算请求顺序、year_count 兜底、切榜更新主题与过期保护', () => {
  const { page, requests, app, timers } = createMemberDataHarness(10)
  page.onLoad({})
  page.onShow()

  // onShow 必须把 user/get 放在最后，保证既有测试兼容；getsportinfo 已发出，year fallback 尚未触发
  assert.equal(requests.at(-1).url, 'user/get')
  assert.equal(requests.filter(r => r.url === 'user/getuserlist').length, 1)
  const infoReq = requests.find(r => r.url === 'user/getsportinfo')
  assert.ok(infoReq)
  assert.equal(infoReq.data.userId, 10)

  // getsportinfo 返回月/总跑量（无 year_count），立即展示月/总目标并懒发起 sort=4 兜底
  infoReq.success({
    data: {
      success: true,
      data: { monthDistance: 86.5, totalDistance: 1420 }
    }
  })
  assert.equal(page.data.hasGoalForecast, true)
  assert.equal(page.data.activeGoal.key, 'month')
  assert.equal(page.data.goalForecasts[1].isPending, true)

  const yearFallbackReq = requests.filter(r => r.url === 'user/getuserlist').at(-1)
  assert.equal(yearFallbackReq.data.sort, 4)
  yearFallbackReq.success({
    data: {
      success: true,
      data: [{ id: 10, year_count: 960 }]
    }
  })
  assert.equal(page.data.goalForecasts[1].isPending, false)
  assert.ok(page.data.goalForecasts[1].targetKm >= 960)

  // 切换 Tab 同步更新 activeGoal、方向与平滑曲线点阵，且右往左切榜落地后自动转回朝右目标方向再弹出台词
  assert.equal(page.data.yearSpeechChars.map(c => c.char).join(''), '千里之行，始于足下')
  for (let i = 1; i < page.data.yearSpeechChars.length; i++) {
    assert.ok(page.data.yearSpeechChars[i].delay > page.data.yearSpeechChars[i - 1].delay)
  }
  const initialCurve = JSON.parse(JSON.stringify(page.data.goalCurveDots))
  assert.equal(initialCurve.length, 16)
  assert.equal(page.data.showYearSpeech, false)

  // 0 -> 1（左往右）：立即朝右，曲线到年跑量前方脚下，直接开口
  page.choose({ currentTarget: { dataset: { index: 1 } } })
  assert.equal(page.data.activeGoal.key, 'year')
  assert.equal(page.data.activeGoal.theme, 'year')
  assert.equal(page.data.runnerDir, 'right')
  assert.equal(page.data.showYearSpeech, true)
  assert.notDeepEqual(page.data.goalCurveDots, initialCurve)
  assert.equal(page.data.goalCurveDots[0].x, 376)
  assert.equal(page.data.goalCurveDots[0].y, 184)

  // 1 -> 2（左往右）：隐藏气泡，曲线到总跑量前方脚下
  page.choose({ currentTarget: { dataset: { index: 2 } } })
  assert.equal(page.data.activeGoal.key, 'total')
  assert.equal(page.data.activeGoal.theme, 'total')
  assert.equal(page.data.showYearSpeech, false)
  assert.equal(page.data.goalForecasts[2].targetKm, 1500)
  assert.equal(page.data.goalCurveDots[0].x, 602)
  assert.equal(page.data.goalCurveDots[0].y, 184)

  // 2 -> 1（右往左）：跳跃中朝左且暂不弹出气泡，曲线保持干净前方路径；420ms 落地后转正朝右并弹出气泡
  page.choose({ currentTarget: { dataset: { index: 1 } } })
  assert.equal(page.data.runnerDir, 'left')
  assert.equal(page.data.showYearSpeech, false)
  assert.equal(page.data.goalCurveDots[0].x, 376)
  assert.equal(timers.length, 1)
  assert.equal(timers[0].ms, 420)
  timers[0].fn()
  assert.equal(page.data.runnerDir, 'right')
  assert.equal(page.data.showYearSpeech, true)

  // 1 -> 0（右往左）：中途快速重切取消旧定时器，落地后转正朝右且不弹年榜气泡
  page.choose({ currentTarget: { dataset: { index: 0 } } })
  assert.equal(page.data.runnerDir, 'left')
  assert.equal(page.data.showYearSpeech, false)
  assert.equal(page.data.goalCurveDots[0].x, 148)
  const turnToZero = timers.at(-1)
  assert.equal(turnToZero.cleared, false)
  turnToZero.fn()
  assert.equal(page.data.runnerDir, 'right')
  assert.equal(page.data.showYearSpeech, false)

  // 页面卸载清理挂起的转向定时器
  page.choose({ currentTarget: { dataset: { index: 2 } } })
  page.choose({ currentTarget: { dataset: { index: 1 } } })
  const pendingTurn = timers.at(-1)
  assert.equal(pendingTurn.cleared, false)
  page.onUnload()
  assert.equal(pendingTurn.cleared, true)
  page.onLoad({ tab: '2' })

  // 切换账号后立即重置旧预测，且旧请求回调不污染新账号
  app.globalData.userId = 20
  page.onShow()
  assert.equal(page.data.hasGoalForecast, false)
  assert.equal(page.data.activeGoal, null)
  infoReq.success({ data: { success: true, data: { monthDistance: 999, totalDistance: 9999 } } })
  assert.equal(page.data.hasGoalForecast, false)

  // 榜单列表包含当前用户时顺便刷新预测数据
  const rankReq20 = requests.filter(r => r.url === 'user/getuserlist' && r.data.sort === 5).at(-1)
  rankReq20.success({
    data: {
      success: true,
      data: [{ id: 20, name: '新跑者', month_count: 42, year_count: 350, total: 480 }]
    }
  })
  assert.equal(page.data.hasGoalForecast, true)
  assert.equal(page.data.goalForecasts[2].targetKm, 500)

  // 退出登录后清空个人目标预测
  app.globalData.userId = 0
  page.onShow()
  assert.equal(page.data.hasGoalForecast, false)
  assert.equal(page.data.goalForecasts.length, 0)
  assert.equal(page.data.goalStatsLoading, false)

  // 页面卸载后迟到回调无效
  app.globalData.userId = 30
  page.onShow()
  const info30 = requests.filter(r => r.url === 'user/getsportinfo').at(-1)
  page.onUnload()
  info30.success({ data: { success: true, data: { monthDistance: 50, totalDistance: 500 } } })
  assert.equal(page.data.hasGoalForecast, false)
})

test('ranking-goal-forecast buildGoalCurveDots: 3 个榜位均从奔跑者前方脚下出发并生成 16 颗等弧长贝塞尔曲线点，避开副标题与年榜嘴边气泡', () => {
  const expectedStartX = {
    0: 148,
    1: 376,
    2: 602
  }
  for (const tab of [0, 1, 2]) {
    for (const dir of ['right', 'left']) {
      const dots = forecast.buildGoalCurveDots(tab, dir)
      assert.equal(dots.length, 16)
      assert.equal(dots[0].idx, 0)
      assert.equal(dots[0].x, expectedStartX[tab])
      assert.equal(dots[0].y, 184)
      assert.equal(dots[15].idx, 15)
      assert.equal(dots[15].x, 536)
      assert.equal(dots[15].y, 4)

      const segLengths = []
      for (let i = 0; i < dots.length; i++) {
        const pt = dots[i]
        assert.equal(pt.x <= 420 && pt.y >= 16 && pt.y <= 58, false, `tab=${tab} dir=${dir} dot=${i} overlaps page-note`)
        if (tab === 1) {
          assert.equal(pt.x >= 370 && pt.x <= 582 && pt.y >= 86 && pt.y <= 126, false, `tab=1 dot=${i} overlaps speech bubble`)
        }
        if (i > 0) {
          assert.ok(pt.delay > dots[i - 1].delay)
          segLengths.push(Math.hypot(pt.x - dots[i - 1].x, pt.y - dots[i - 1].y))
        }
      }
      const minSeg = Math.min(...segLengths)
      const maxSeg = Math.max(...segLengths)
      assert.ok(maxSeg / minSeg < 1.25, `arc-length spacing uneven for tab=${tab} dir=${dir}: ${minSeg}..${maxSeg}`)
    }
  }
})

test('memberdata WXML/WXSS: 头部右侧目标卡片、脚下平滑曲线点阵与年跑量嘴边气泡台词完整', () => {
  assert.equal(wxmlSource.includes('goal-forecast-bar'), false)
  assert.equal(wxssSource.includes('.goal-forecast-bar'), false)
  assert.equal(wxmlSource.includes('sort-goal-slots'), false)
  assert.equal(wxmlSource.includes('goal-pill'), false)
  assert.equal(wxssSource.includes('.sort-goal-slots'), false)
  assert.equal(wxssSource.includes('.goal-pill'), false)
  assert.equal(wxmlSource.includes('hero-goal-rail'), false)
  assert.equal(wxmlSource.includes('hero-goal-stem'), false)
  assert.equal(wxmlSource.includes('runner-goal-uplink'), false)
  assert.equal(wxssSource.includes('.hero-goal-rail'), false)
  assert.equal(wxssSource.includes('.hero-goal-stem'), false)
  assert.equal(wxssSource.includes('.runner-goal-uplink'), false)

  assert.match(wxmlSource, /class="ranking-head-main"/)
  assert.match(wxmlSource, /class="hero-goal-card is-ready theme-\{\{activeGoal\.theme\}\}/)
  assert.match(wxmlSource, /class="hero-goal-live-dot"/)
  assert.match(wxmlSource, /class="hero-goal-card is-guest"/)
  assert.match(wxmlSource, /class="ranking-curve-zone"/)
  assert.match(wxmlSource, /class="goal-curve-overlay theme-\{\{activeGoal\.theme\}\}"/)
  assert.match(wxmlSource, /class="goal-curve-dot"/)
  assert.match(wxmlSource, /class="goal-curve-anchor"/)
  assert.match(wxmlSource, /wx:if="\{\{activeIndex === 1 && showYearSpeech\}\}"[\s\S]*class="runner-speech dir-\{\{runnerDir\}\}/)
  assert.match(wxmlSource, /class="runner-speech-bubble"/)
  assert.match(wxmlSource, /class="speech-char"/)
  assert.match(wxmlSource, /class="runner-speech-tail"/)

  assert.match(wxssSource, /\.goal-curve-overlay\s*\{[^}]*height:\s*204rpx;[^}]*z-index:\s*2/)
  assert.match(wxssSource, /\.goal-curve-dot\s*\{[^}]*transition:\s*left 420ms/)
  assert.match(wxssSource, /\.goal-curve-anchor\s*\{[^}]*left:\s*536rpx/)
  assert.match(wxssSource, /\.runner-speech\.dir-left\s*\{[^}]*right:\s*calc\(50% \+ 34rpx\)/)
  assert.match(wxssSource, /@keyframes\s+heroGoalSwapA/)
  assert.match(wxssSource, /@keyframes\s+heroGoalSwapB/)
  assert.match(wxssSource, /@keyframes\s+heroLiveDotPulse/)
  assert.match(wxssSource, /@keyframes\s+goalCurveWave/)
  assert.match(wxssSource, /@keyframes\s+goalBarShimmer/)
  assert.match(wxssSource, /@keyframes\s+speechPopA/)
  assert.match(wxssSource, /@keyframes\s+speechPopB/)
  assert.match(wxssSource, /@keyframes\s+speechPopLeftA/)
  assert.match(wxssSource, /@keyframes\s+speechPopLeftB/)
  assert.match(wxssSource, /@keyframes\s+speechCharSpeak/)
})

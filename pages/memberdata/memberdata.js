const util = require('../../utils/util.js')
const { getGenderType, addProfileBadges, resolveCheckinMarathonStatus } = require('../../utils/profile-badges.js')
const { buildRankingGoalForecasts, buildGoalCurveDots, parseNonNegativeNumber } = require('../../utils/ranking-goal-forecast.js')
const monthlyRankingLikes = require('../../utils/monthly-ranking-likes.js')
const playPageMotion = require('../../utils/page-motion.js')
const app = getApp()
const PAGE_SIZE = 30
const MARATHON_BADGE_CONCURRENCY = 4
const MAX_SPORT_PAGES = 100
const YEAR_SPEECH_CHARS = [
  { char: '千', delay: 280 },
  { char: '里', delay: 345 },
  { char: '之', delay: 410 },
  { char: '行', delay: 475 },
  { char: '，', delay: 540 },
  { char: '始', delay: 670 },
  { char: '于', delay: 735 },
  { char: '足', delay: 800 },
  { char: '下', delay: 865 }
]

function hasMoreSportPages(body, currentPage, recordCount) {
  if (recordCount === 0 || currentPage >= MAX_SPORT_PAGES) return false
  const pageTotal = Number(body && body.page_total)
  if (Number.isFinite(pageTotal) && pageTotal > 0) {
    return currentPage < pageTotal
  }
  const total = Number(body && body.total)
  const pageSize = Number(body && body.page_size)
  if (Number.isFinite(total) && total > 0 && Number.isFinite(pageSize) && pageSize > 0) {
    return currentPage < Math.ceil(total / pageSize)
  }
  return false
}

function hasValue(value) {
  return value !== undefined && value !== null && value !== ''
}

function formatDistance(value, decimals = 2) {
  if (!hasValue(value)) return '—'
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  const precision = decimals === 0 ? 0 : 2
  const factor = precision === 0 ? 1 : 100
  const rounded = Math.round(number * factor) / factor
  if (Math.abs(rounded) === 0) return '-'
  return rounded.toFixed(precision)
}

Page({
  data: {
    tabbar: {},
    pageMotion: false,
    tabs: [
      { label: '月跑量', sort: 3, field: 'month_count', countField: 'month_times', decimals: 2 },
      { label: '年跑量', sort: 4, field: 'year_count', countField: 'year_times', decimals: 0 },
      { label: '总跑量', sort: 5, field: 'total', countField: 'sport_times', decimals: 0 }
    ],
    activeIndex: 0,
    runnerHopPhase: '',
    runnerDir: 'right',
    isFemaleRunner: false,
    goalForecasts: [],
    hasGoalForecast: false,
    activeGoal: null,
    goalStatsLoading: false,
    goalCurveDots: buildGoalCurveDots(0, 'right'),
    yearSpeechChars: YEAR_SPEECH_CHARS,
    showYearSpeech: false,
    dataList: [],
    myId: '',
    userId: 0,
    page: 1,
    pageSize: PAGE_SIZE,
    loading: false,
    loadingMore: false,
    error: false,
    hasMore: true,
    loaded: false
  },

  onLoad(options) {
    const userId = app.globalData.userId || 0
    let activeIndex = 0
    if (options && options.type) {
      if (options.type === "year" || options.sort === "4") {
        activeIndex = 1
      } else if (options.type === "total" || options.sort === "5") {
        activeIndex = 2
      } else if (options.type === "month" || options.sort === "3") {
        activeIndex = 0
      }
    } else if (options && options.tab !== undefined) {
      const parsed = parseInt(options.tab, 10)
      if (!isNaN(parsed) && parsed >= 0 && parsed < this.data.tabs.length) {
        activeIndex = parsed
      }
    }
    const entryIndex = ['month', 'year', 'total'].indexOf(app.globalData.rankingEntryType)
    if (entryIndex >= 0) activeIndex = entryIndex
    this._destroyed = false
    this._marathonBadgeCache = this._marathonBadgeCache || {}
    this._marathonInflight = this._marathonInflight || {}
    this._likeInflight = {}
    this._likeBurstTimers = {}
    this._likeSummaryVersion = 0
    this._myStats = { monthKm: null, yearKm: null, totalKm: null, yearFallbackDone: false }
    this._goalStatsVersion = 0
    clearTimeout(this._runnerTurnTimer)
    this.setData({
      userId: userId,
      myId: userId,
      activeIndex: activeIndex,
      runnerHopPhase: '',
      runnerDir: 'right',
      showYearSpeech: activeIndex === 1,
      goalCurveDots: buildGoalCurveDots(activeIndex, 'right')
    })
    this.fetchRanking(true)
  },

  onUnload() {
    this._destroyed = true
    this.requestId = (this.requestId || 0) + 1
    this._goalStatsVersion = (this._goalStatsVersion || 0) + 1
    this._likeSummaryVersion = (this._likeSummaryVersion || 0) + 1
    this._likeInflight = {}
    this.clearAllLikeBurstTimers()
    clearTimeout(this._runnerTurnTimer)
    clearTimeout(this._pageMotionStartTimer)
    clearTimeout(this._pageMotionTimer)
  },

  onReady() {
    wx.hideTabBar({ fail: () => {} })
  },

  onShow() {
    app.editTabbar()
    wx.hideTabBar({ fail: () => {} })
    playPageMotion(this)
    const userId = app.globalData.userId || 0
    const profileVersion = (this._profileVersion || 0) + 1
    this._profileVersion = profileVersion
    if (!userId || String(userId) !== String(this.data.userId)) {
      this.setData({ isFemaleRunner: false })
      this.resetGoalStats(Number(userId) > 0)
    }
    this.loadMyGoalStats(userId)
    if (Number(userId) > 0) {
      util.request('user/get', 'POST', { id: userId }, '', (res) => {
        if (this._destroyed || profileVersion !== this._profileVersion || String(app.globalData.userId) !== String(userId)) return
        const body = res && res.data
        if (body && body.success && body.data) {
          this.setData({ isFemaleRunner: getGenderType(body.data.sex) === 'female' })
        }
      })
    }
    if (String(userId) !== String(this.data.userId)) {
      this.requestId = (this.requestId || 0) + 1
      this._likeInflight = {}
      this.clearAllLikeBurstTimers()
      this._likeSummaryVersion = (this._likeSummaryVersion || 0) + 1
      this.setData({ userId: userId, myId: userId, dataList: [], page: 1, hasMore: true, error: false, loaded: false, loading: false, loadingMore: false })
      this.fetchRanking(true)
    } else if (this.data.activeIndex === 0 && Array.isArray(this.data.dataList) && this.data.dataList.length > 0) {
      this.refreshMonthlyLikes()
    }
    const entryIndex = ['month', 'year', 'total'].indexOf(app.globalData.rankingEntryType)
    delete app.globalData.rankingEntryType
    if (entryIndex >= 0 && entryIndex !== this.data.activeIndex) {
      this.choose({ currentTarget: { dataset: { index: entryIndex } } })
    }
  },

  resetGoalStats(loading = false) {
    this._myStats = { monthKm: null, yearKm: null, totalKm: null, yearFallbackDone: false }
    this.setData({
      goalForecasts: [],
      hasGoalForecast: false,
      activeGoal: null,
      goalStatsLoading: Boolean(loading)
    })
  },

  recomputeGoalForecasts() {
    const forecasts = buildRankingGoalForecasts(this._myStats)
    if (!forecasts) {
      this.setData({
        goalForecasts: [],
        hasGoalForecast: false,
        activeGoal: null
      })
      return
    }
    const idx = this.data.activeIndex || 0
    this.setData({
      goalForecasts: forecasts,
      hasGoalForecast: true,
      activeGoal: forecasts[idx] || forecasts[0] || null,
      goalStatsLoading: false
    })
  },

  mergeMyStats(patch) {
    if (!patch || typeof patch !== 'object') return
    const cur = this._myStats || { monthKm: null, yearKm: null, totalKm: null, yearFallbackDone: false }
    let changed = false
    for (const key of ['monthKm', 'yearKm', 'totalKm']) {
      const val = parseNonNegativeNumber(patch[key])
      if (val !== null && cur[key] !== val) {
        cur[key] = val
        changed = true
      }
    }
    if (patch.yearFallbackDone && !cur.yearFallbackDone) {
      cur.yearFallbackDone = true
      changed = true
    }
    this._myStats = cur
    if (changed) {
      this.recomputeGoalForecasts()
    }
  },

  loadMyGoalStats(userId) {
    const version = (this._goalStatsVersion || 0) + 1
    this._goalStatsVersion = version
    if (!(Number(userId) > 0)) {
      this.resetGoalStats(false)
      return
    }
    if (!this.data.hasGoalForecast) {
      this.setData({ goalStatsLoading: true })
    }
    util.request('user/getsportinfo', 'POST', { userId }, '', (res) => {
      if (this._destroyed || version !== this._goalStatsVersion || String(app.globalData.userId) !== String(userId)) return
      const body = res && res.data
      if (body && body.success && body.data) {
        const info = body.data
        const monthKm = parseNonNegativeNumber(hasValue(info.monthDistance) ? info.monthDistance : info.month_count)
        const totalKm = parseNonNegativeNumber(hasValue(info.totalDistance) ? info.totalDistance : info.total)
        const yearKm = parseNonNegativeNumber(hasValue(info.year_count) ? info.year_count : info.yearDistance)
        this.mergeMyStats({
          monthKm,
          totalKm,
          yearKm,
          yearFallbackDone: yearKm !== null
        })
        if (this._myStats && this._myStats.yearKm === null && !this._myStats.yearFallbackDone) {
          const openId = (typeof wx !== 'undefined' && typeof wx.getStorageSync === 'function' ? wx.getStorageSync('openId') : '') || app.globalData.openId || ''
          util.request('user/getuserlist', 'POST', {
            nickName: '',
            mobile: '',
            openId: openId,
            sort: 4,
            levelId: '',
            page: 1,
            size: 100
          }, '', (yrRes) => {
            if (this._destroyed || version !== this._goalStatsVersion || String(app.globalData.userId) !== String(userId)) return
            let foundYearKm = null
            let foundMonthKm = null
            let foundTotalKm = null
            const yrBody = yrRes && yrRes.data
            if (yrBody && yrBody.success && Array.isArray(yrBody.data)) {
              const me = yrBody.data.find(item => String(item.id) === String(userId) || (openId && item.open_id === openId))
              if (me) {
                foundYearKm = parseNonNegativeNumber(me.year_count)
                foundMonthKm = parseNonNegativeNumber(me.month_count)
                foundTotalKm = parseNonNegativeNumber(me.total)
              }
            }
            this.mergeMyStats({
              monthKm: foundMonthKm,
              yearKm: foundYearKm,
              totalKm: foundTotalKm,
              yearFallbackDone: true
            })
          }, () => {
            if (this._destroyed || version !== this._goalStatsVersion || String(app.globalData.userId) !== String(userId)) return
            this.mergeMyStats({ yearFallbackDone: true })
          })
        }
      } else if (!this.data.hasGoalForecast) {
        this.setData({ goalStatsLoading: false })
      }
    }, () => {
      if (this._destroyed || version !== this._goalStatsVersion || String(app.globalData.userId) !== String(userId)) return
      if (!this.data.hasGoalForecast) {
        this.setData({ goalStatsLoading: false })
      }
    })
  },

  openMyPage() {
    wx.switchTab({ url: '/pages/mydata/mydata' })
  },

  choose(e) {
    const index = Number(e.currentTarget.dataset.index)
    if (index === this.data.activeIndex) return
    const prevIndex = this.data.activeIndex
    this.requestId = (this.requestId || 0) + 1
    this.clearAllLikeBurstTimers()
    clearTimeout(this._runnerTurnTimer)
    const forecasts = this.data.goalForecasts || []
    const nextDir = index < prevIndex ? 'left' : 'right'
    this.setData({
      activeIndex: index,
      activeGoal: forecasts[index] || this.data.activeGoal || null,
      runnerDir: nextDir,
      runnerHopPhase: this.data.runnerHopPhase === 'hop-a' ? 'hop-b' : 'hop-a',
      showYearSpeech: index === 1 && nextDir === 'right',
      goalCurveDots: buildGoalCurveDots(index, 'right'),
      dataList: [],
      page: 1,
      hasMore: true,
      error: false,
      loaded: false,
      loading: false,
      loadingMore: false
    })
    if (nextDir === 'left' && typeof setTimeout === 'function') {
      this._runnerTurnTimer = setTimeout(() => {
        if (this._destroyed || this.data.activeIndex !== index) return
        this.setData({
          runnerDir: 'right',
          showYearSpeech: index === 1
        })
      }, 420)
    }
    this.fetchRanking(true)
  },

  fetchRanking(reset) {
    if (this.data.loading || this.data.loadingMore) return
    const requestId = (this.requestId || 0) + 1
    this.requestId = requestId
    const tab = this.data.tabs[this.data.activeIndex]
    const page = reset ? 1 : this.data.page
    this.setData({ loading: !!reset, loadingMore: !reset, error: false })

    util.request('user/getuserlist', 'POST', {
      nickName: '', mobile: '', openId: '', sort: tab.sort, levelId: '',
      page: page, size: PAGE_SIZE
    }, '', (res) => {
      if (this._destroyed || requestId !== this.requestId) return
      const response = res && res.data
      if (!response || !response.success || !Array.isArray(response.data)) {
        this.setData({ loading: false, loadingMore: false, error: true, loaded: true })
        return
      }

      const isMonthRanking = tab.sort === 3
      const likeSummary = isMonthRanking
        ? this.getLikeService().getCachedSummary({
            userId: this.data.userId,
            targetIds: response.data.map(item => item && item.id),
            rows: response.data
          })
        : null
      const badgeCache = this._marathonBadgeCache || (this._marathonBadgeCache = {})
      const pendingMarathonIds = []
      const rows = response.data.map((item, index) => {
        const name = hasValue(item.name) ? item.name : item.nick_name
        const base = addProfileBadges(item)
        const key = hasValue(item.id) ? String(item.id) : ''
        const cachedStatus = key ? badgeCache[key] : null
        // 成员榜单的全马/半马徽标严格依据历史打卡记录，不使用手动录入的完赛成绩字段
        base.hasFullMarathon = cachedStatus ? Boolean(cachedStatus.hasFullMarathon) : false
        base.hasHalfMarathon = cachedStatus ? Boolean(cachedStatus.hasHalfMarathon) : false
        if (key && !cachedStatus) {
          pendingMarathonIds.push(item.id)
        }
        const rawCount = item[tab.countField]
        const parsedCount = hasValue(rawCount) ? Number(rawCount) : NaN
        const showRunCount = !(hasValue(rawCount) && Number.isFinite(parsedCount) && parsedCount <= 0)
        const rawDistance = item[tab.field]
        const displayDistance = formatDistance(rawDistance, tab.decimals)
        const hasRunDistance = displayDistance !== '-' && displayDistance !== '—' && Number(rawDistance) > 0
        const rank = (page - 1) * PAGE_SIZE + index + 1
        const isMe = Number(this.data.userId) > 0 && String(item.id) === String(this.data.userId)
        const likeInfo = (isMonthRanking && likeSummary && likeSummary.byTargetId && key)
          ? likeSummary.byTargetId[key]
          : null
        const likeState = monthlyRankingLikes.resolveRowLikeState({
          isMonthRanking,
          hasRunDistance,
          rank,
          isMe,
          likeCount: likeInfo ? likeInfo.likeCount : 0,
          likedToday: likeInfo ? Boolean(likeInfo.likedToday) : false
        })
        return Object.assign(base, {
          displayName: hasValue(name) ? name : '跑者',
          displayCount: hasValue(rawCount) ? rawCount : '—',
          showRunCount: showRunCount,
          displayDistance: displayDistance,
          hasRunDistance: hasRunDistance,
          rank: rank,
          isMe: isMe,
          likeCount: likeState.likeCount,
          likedToday: likeState.likedToday,
          showLike: likeState.showLike,
          canLike: likeState.canLike,
          likePreserved: likeState.likePreserved,
          likePopPhase: '',
          likeBurstActive: false
        })
      })
      const combined = reset ? rows : this.data.dataList.concat(rows)
      this.setData({
        dataList: combined,
        page: page + 1,
        hasMore: rows.length === PAGE_SIZE,
        loading: false,
        loadingMore: false,
        error: false,
        loaded: true
      })
      if (Number(this.data.userId) > 0) {
        const me = response.data.find(item => item && String(item.id) === String(this.data.userId))
        if (me) {
          this.mergeMyStats({
            monthKm: parseNonNegativeNumber(me.month_count),
            yearKm: parseNonNegativeNumber(me.year_count),
            totalKm: parseNonNegativeNumber(me.total)
          })
        }
      }
      if (isMonthRanking && rows.length > 0 && this.getLikeService().isServerEnabled()) {
        this.enrichMonthlyLikes(rows.map(r => r.id), response.data, requestId)
      }
      if (pendingMarathonIds.length > 0) {
        this.enrichMarathonBadges(pendingMarathonIds, requestId)
      }
    }, () => {
      if (this._destroyed || requestId !== this.requestId) return
      this.setData({ loading: false, loadingMore: false, error: true, loaded: true })
    })
  },

  applyMarathonCacheToList() {
    if (this._destroyed || !Array.isArray(this.data.dataList) || this.data.dataList.length === 0) return
    const cache = this._marathonBadgeCache || {}
    let changed = false
    const nextList = this.data.dataList.map((row) => {
      if (!row || !hasValue(row.id)) return row
      const cached = cache[String(row.id)]
      if (!cached) return row
      const nextFull = Boolean(cached.hasFullMarathon)
      const nextHalf = Boolean(cached.hasHalfMarathon)
      if (Boolean(row.hasFullMarathon) === nextFull && Boolean(row.hasHalfMarathon) === nextHalf) {
        return row
      }
      changed = true
      return Object.assign({}, row, {
        hasFullMarathon: nextFull,
        hasHalfMarathon: nextHalf
      })
    })
    if (changed) {
      this.setData({ dataList: nextList })
    }
  },

  hasRunnerInList(uid) {
    const list = this.data && this.data.dataList
    if (!Array.isArray(list) || !hasValue(uid)) return false
    const target = String(uid)
    return list.some((row) => row && hasValue(row.id) && String(row.id) === target)
  },

  fetchUserCheckinBadges(uid, batchRequestId, done) {
    const key = String(uid)
    const cache = this._marathonBadgeCache || (this._marathonBadgeCache = {})
    const inflight = this._marathonInflight || (this._marathonInflight = {})

    const finish = (finalStatus) => {
      delete inflight[key]
      if (!this._destroyed && finalStatus) {
        cache[key] = finalStatus
        this.applyMarathonCacheToList()
      }
      done()
    }

    const fetchPage = (page, accStatus) => {
      if (this._destroyed || (batchRequestId !== this.requestId && !this.hasRunnerInList(uid))) {
        finish(null)
        return
      }
      util.request('user/getsportlist', 'POST', { userId: uid, type: -1, page }, '', (res) => {
        if (this._destroyed) {
          finish(null)
          return
        }
        const body = res && res.data
        if (!body || body.success === false) {
          finish(null)
          return
        }
        let records = body.data
        if (!Array.isArray(records)) {
          const okZero = body.success === true || body.success === 1 || body.success === '1'
          if (okZero && Number(body.total) === 0) {
            records = []
          } else {
            finish(null)
            return
          }
        }

        const nextStatus = resolveCheckinMarathonStatus(records, accStatus)
        // 单次 >= 42km 即可确定为全马（半马互斥关闭），无需继续翻查剩余历史打卡页
        if (nextStatus.hasFullMarathon) {
          finish({ hasFullMarathon: true, hasHalfMarathon: false })
          return
        }
        if (hasMoreSportPages(body, page, records.length)) {
          fetchPage(page + 1, nextStatus)
          return
        }
        finish(nextStatus)
      }, () => {
        finish(null)
      })
    }

    fetchPage(1, { hasFullMarathon: false, hasHalfMarathon: false })
  },

  enrichMarathonBadges(userIds, batchRequestId) {
    if (this._destroyed || !Array.isArray(userIds) || userIds.length === 0) return
    const cache = this._marathonBadgeCache || (this._marathonBadgeCache = {})
    const inflight = this._marathonInflight || (this._marathonInflight = {})
    const seen = {}
    const queue = []

    for (let i = 0; i < userIds.length; i++) {
      const uid = userIds[i]
      if (!hasValue(uid)) continue
      const key = String(uid)
      if (seen[key] || cache[key] || inflight[key]) continue
      seen[key] = true
      queue.push(uid)
    }

    if (queue.length === 0) return

    let cursor = 0
    const runNext = () => {
      if (this._destroyed || batchRequestId !== this.requestId) return
      while (cursor < queue.length) {
        const uid = queue[cursor++]
        const key = String(uid)
        if (cache[key] || inflight[key]) continue
        inflight[key] = true
        this.fetchUserCheckinBadges(uid, batchRequestId, runNext)
        return
      }
    }

    const workerCount = Math.min(MARATHON_BADGE_CONCURRENCY, queue.length)
    for (let w = 0; w < workerCount; w++) {
      runNext()
    }
  },

  getLikeService() {
    if (!this._likeService) {
      this._likeService = monthlyRankingLikes.createService()
    }
    return this._likeService
  },

  applyMonthlyLikesToList(byTargetId) {
    if (this._destroyed || this.data.activeIndex !== 0 || !byTargetId) return
    const list = this.data.dataList
    if (!Array.isArray(list) || list.length === 0) return
    let changed = false
    const nextList = list.map((row) => {
      if (!row || !hasValue(row.id)) return row
      const key = String(row.id)
      const info = byTargetId[key]
      if (!info) return row
      const nextState = monthlyRankingLikes.resolveRowLikeState({
        isMonthRanking: true,
        hasRunDistance: row.hasRunDistance,
        rank: row.rank,
        isMe: row.isMe,
        likeCount: info.likeCount,
        likedToday: info.likedToday
      })
      if (
        (Number(row.likeCount) || 0) === nextState.likeCount &&
        Boolean(row.likedToday) === nextState.likedToday &&
        Boolean(row.showLike) === nextState.showLike &&
        Boolean(row.canLike) === nextState.canLike &&
        Boolean(row.likePreserved) === nextState.likePreserved
      ) {
        return row
      }
      changed = true
      return Object.assign({}, row, nextState)
    })
    if (changed) {
      this.setData({ dataList: nextList })
    }
  },

  enrichMonthlyLikes(targetIds, rows, batchRequestId) {
    const service = this.getLikeService()
    if (this._destroyed || this.data.activeIndex !== 0 || !Array.isArray(targetIds) || targetIds.length === 0) return
    const version = (this._likeSummaryVersion || 0) + 1
    this._likeSummaryVersion = version
    const userId = this.data.userId || 0
    service.loadSummary({ userId, targetIds, rows }).then((summary) => {
      if (this._destroyed || batchRequestId !== this.requestId || this.data.activeIndex !== 0 || String(this.data.userId) !== String(userId)) return
      if (summary && summary.byTargetId) {
        this.applyMonthlyLikesToList(summary.byTargetId)
      }
    }).catch(() => {
      // 点赞统计加载失败不阻塞榜单主体展示
    })
  },

  refreshMonthlyLikes() {
    if (this._destroyed || this.data.activeIndex !== 0) return
    const list = this.data.dataList
    if (!Array.isArray(list) || list.length === 0) return
    const targetIds = list.map(row => row && row.id).filter(hasValue)
    if (targetIds.length === 0) return
    const service = this.getLikeService()
    const cached = service.getCachedSummary({ userId: this.data.userId, targetIds })
    if (cached && cached.byTargetId) {
      this.applyMonthlyLikesToList(cached.byTargetId)
    }
    if (service.isServerEnabled()) {
      this.enrichMonthlyLikes(targetIds, null, this.requestId)
    }
  },

  updateRowLikeState(targetKey, patch) {
    const list = this.data.dataList
    if (!Array.isArray(list) || list.length === 0) return
    const isMonthRanking = this.data.activeIndex === 0
    let changed = false
    const nextList = list.map((row) => {
      if (!row || String(row.id) !== targetKey) return row
      changed = true
      const merged = Object.assign({}, row, patch)
      const derived = monthlyRankingLikes.resolveRowLikeState({
        isMonthRanking,
        hasRunDistance: merged.hasRunDistance,
        rank: merged.rank,
        isMe: merged.isMe,
        likeCount: merged.likeCount,
        likedToday: merged.likedToday
      })
      return Object.assign(merged, derived)
    })
    if (changed) {
      this.setData({ dataList: nextList })
    }
  },

  clearLikeBurstTimer(targetKey) {
    const timers = this._likeBurstTimers
    if (!timers || !timers[targetKey]) return
    if (typeof clearTimeout === 'function') {
      clearTimeout(timers[targetKey])
    }
    delete timers[targetKey]
  },

  clearAllLikeBurstTimers() {
    const timers = this._likeBurstTimers
    if (!timers) return
    const keys = Object.keys(timers)
    for (let i = 0; i < keys.length; i++) {
      if (typeof clearTimeout === 'function') {
        clearTimeout(timers[keys[i]])
      }
    }
    this._likeBurstTimers = {}
  },

  scheduleLikeBurstCleanup(targetKey, burstRequestId) {
    this.clearLikeBurstTimer(targetKey)
    if (typeof setTimeout !== 'function') return
    const timers = this._likeBurstTimers || (this._likeBurstTimers = {})
    timers[targetKey] = setTimeout(() => {
      delete timers[targetKey]
      if (this._destroyed || burstRequestId !== this.requestId || this.data.activeIndex !== 0) return
      this.updateRowLikeState(targetKey, { likeBurstActive: false })
    }, 860)
  },

  onLikeTap(e) {
    if (this.data.activeIndex !== 0) return
    const targetId = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id
    if (!hasValue(targetId)) return
    const targetKey = String(targetId)
    const userId = Number(this.data.userId || app.globalData.userId || 0)

    const row = (this.data.dataList || []).find(item => item && String(item.id) === targetKey)
    if (!row || !row.hasRunDistance) return
    if (row.isMe || (userId > 0 && targetKey === String(userId))) {
      wx.showToast({ title: '不能给自己点赞', icon: 'none' })
      return
    }
    if (row.likedToday) {
      wx.showToast({ title: '今天已经点过赞了', icon: 'none' })
      return
    }
    if (!(Number(row.rank) >= 1 && Number(row.rank) <= 3)) {
      wx.showToast({ title: '仅前三名可点赞，已保留其本月获赞', icon: 'none' })
      return
    }
    if (!(userId > 0)) {
      wx.showModal({
        title: '提示',
        content: '登录后即可为跑友点赞，是否前往登录？',
        confirmText: '去登录',
        cancelText: '暂不',
        success: (res) => {
          if (res && res.confirm) {
            this.openMyPage()
          }
        }
      })
      return
    }

    const inflight = this._likeInflight || (this._likeInflight = {})
    if (inflight[targetKey]) return
    inflight[targetKey] = true

    const prevCount = Number(row.likeCount) || 0
    const prevLiked = Boolean(row.likedToday)
    const prevPhase = row.likePopPhase || ''
    const nextPhase = prevPhase === 'a' ? 'b' : 'a'
    const burstRequestId = this.requestId

    this.updateRowLikeState(targetKey, {
      likeCount: prevCount + 1,
      likedToday: true,
      likePopPhase: nextPhase,
      likeBurstActive: true
    })
    this.scheduleLikeBurstCleanup(targetKey, burstRequestId)

    return this.getLikeService().likeRunner({
      userId,
      targetUserId: targetKey,
      rank: row.rank,
      hasRunDistance: row.hasRunDistance
    }).then((result) => {
      delete inflight[targetKey]
      if (this._destroyed || this.data.activeIndex !== 0 || String(this.data.userId) !== String(userId)) return
      const nextCount = Number.isFinite(Number(result && result.likeCount)) ? Number(result.likeCount) : (prevCount + 1)
      this.updateRowLikeState(targetKey, {
        likeCount: nextCount,
        likedToday: true,
        likePopPhase: nextPhase
      })
    }).catch((err) => {
      delete inflight[targetKey]
      this.clearLikeBurstTimer(targetKey)
      if (this._destroyed || String(this.data.userId) !== String(userId)) return
      const code = err && err.code
      if (code === 'ALREADY_LIKED_TODAY') {
        const serverCount = err && err.likeCount
        this.updateRowLikeState(targetKey, {
          likeCount: (serverCount !== null && serverCount !== undefined) ? serverCount : prevCount,
          likedToday: true,
          likePopPhase: prevPhase,
          likeBurstActive: false
        })
        wx.showToast({ title: '今天已经点过赞了', icon: 'none' })
        return
      }
      this.updateRowLikeState(targetKey, {
        likeCount: prevCount,
        likedToday: prevLiked,
        likePopPhase: prevPhase,
        likeBurstActive: false
      })
      wx.showToast({
        title: (err && err.message) || '点赞失败，请稍后重试',
        icon: 'none'
      })
    })
  },

  retry() {
    this.fetchRanking(true)
  },

  onReachBottom() {
    if (this.data.hasMore && !this.data.loading && !this.data.loadingMore && !this.data.error) {
      this.fetchRanking(false)
    }
  },

  myData(e) {
    const id = e.currentTarget.dataset.id
    if (!hasValue(id)) return
    if (this.data.userId && String(id) === String(this.data.userId)) {
      wx.switchTab({ url: '../mydata/mydata' })
    } else {
      wx.navigateTo({ url: '../othersdata/othersdata?id=' + id })
    }
  }
})

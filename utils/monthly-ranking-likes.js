const defaultConfig = require('./monthly-ranking-like-config.js')

const STORAGE_PREFIX = 'wrc-monthly-ranking-likes-v1:'

function pad2(n) {
  return n < 10 ? '0' + n : String(n)
}

function toValidDate(now) {
  if (now instanceof Date && !isNaN(now.getTime())) return now
  if (typeof now === 'function') {
    const val = now()
    if (val instanceof Date && !isNaN(val.getTime())) return val
  }
  return new Date()
}

function getMonthKey(now) {
  const d = toValidDate(now)
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1)
}

function getDayKey(now) {
  const d = toValidDate(now)
  return getMonthKey(d) + '-' + pad2(d.getDate())
}

function failure(message, code, extra) {
  const error = new Error(message)
  error.code = code || 'LIKE_ERROR'
  if (extra && typeof extra === 'object') {
    Object.assign(error, extra)
  }
  return error
}

function hasValue(val) {
  return val !== undefined && val !== null && val !== ''
}

function toNonNegativeInt(val) {
  if (!hasValue(val) || typeof val === 'boolean') return null
  const num = Number(val)
  if (!Number.isFinite(num) || num < 0) return null
  return Math.floor(num)
}

function toBoolFlag(val) {
  return val === true || val === 1 || val === '1' || val === 'true'
}

function extractInlineLikeInfo(row) {
  if (!row || typeof row !== 'object') {
    return { hasCount: false, likeCount: 0, hasLikedFlag: false, likedToday: false }
  }
  const rawCount = hasValue(row.month_like_count)
    ? row.month_like_count
    : (hasValue(row.monthLikes)
      ? row.monthLikes
      : (hasValue(row.like_count) ? row.like_count : row.likeCount))
  const parsedCount = toNonNegativeInt(rawCount)

  const rawLiked = row.liked_today !== undefined
    ? row.liked_today
    : (row.has_liked_today !== undefined ? row.has_liked_today : row.likedToday)
  const hasLikedFlag = rawLiked !== undefined && rawLiked !== null && rawLiked !== ''

  return {
    hasCount: parsedCount !== null,
    likeCount: parsedCount !== null ? parsedCount : 0,
    hasLikedFlag: hasLikedFlag,
    likedToday: hasLikedFlag ? toBoolFlag(rawLiked) : false
  }
}

function normalizeTargetIds(targetIds) {
  if (!Array.isArray(targetIds)) return []
  const seen = Object.create(null)
  const out = []
  for (let i = 0; i < targetIds.length; i++) {
    const raw = targetIds[i]
    if (!hasValue(raw)) continue
    const key = String(raw).trim()
    if (!key || seen[key]) continue
    seen[key] = true
    out.push(key)
  }
  return out
}

function buildRowsById(rows) {
  const map = Object.create(null)
  if (!Array.isArray(rows)) return map
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    if (!row || !hasValue(row.id)) continue
    map[String(row.id)] = row
  }
  return map
}

function createService(options = {}) {
  const config = Object.assign({}, defaultConfig, options.config || {})
  const getNow = typeof options.now === 'function' ? options.now : () => new Date()
  const sdk = () => options.wxApi || (typeof wx !== 'undefined' ? wx : null)

  function readPreviewStore(monthKey) {
    const empty = { schema: 1, month: monthKey, counts: {}, dailyByViewer: {} }
    const api = sdk()
    if (!api || typeof api.getStorageSync !== 'function') return empty
    try {
      const saved = api.getStorageSync(STORAGE_PREFIX + monthKey)
      if (!saved || saved.schema !== 1 || saved.month !== monthKey) return empty
      return {
        schema: 1,
        month: monthKey,
        counts: (saved.counts && typeof saved.counts === 'object' && !Array.isArray(saved.counts))
          ? Object.assign({}, saved.counts)
          : {},
        dailyByViewer: (saved.dailyByViewer && typeof saved.dailyByViewer === 'object' && !Array.isArray(saved.dailyByViewer))
          ? Object.assign({}, saved.dailyByViewer)
          : {}
      }
    } catch (e) {
      return empty
    }
  }

  function writePreviewStore(monthKey, store) {
    const api = sdk()
    if (!api || typeof api.setStorageSync !== 'function') return
    try {
      api.setStorageSync(STORAGE_PREFIX + monthKey, store)
    } catch (e) {
      // 忽略本地存储空间不足等异常，避免影响榜单主流程。
    }
  }

  function isLikedTodayInStore(store, userId, targetKey, dayKey) {
    if (!(Number(userId) > 0)) return false
    const entry = store.dailyByViewer[String(userId)]
    if (!entry || entry.day !== dayKey || !Array.isArray(entry.targetIds)) return false
    return entry.targetIds.indexOf(targetKey) !== -1
  }

  function getCachedSummary(params = {}) {
    const userId = Number(params.userId) || 0
    const monthKey = params.monthKey || getMonthKey(getNow())
    const dayKey = params.dayKey || getDayKey(getNow())
    const rowsById = buildRowsById(params.rows)
    const ids = normalizeTargetIds(params.targetIds || Object.keys(rowsById))
    const byTargetId = Object.create(null)

    if (config.enabled) {
      for (let i = 0; i < ids.length; i++) {
        const key = ids[i]
        const inline = extractInlineLikeInfo(rowsById[key])
        byTargetId[key] = {
          likeCount: inline.hasCount ? inline.likeCount : 0,
          likedToday: inline.hasLikedFlag ? inline.likedToday : false
        }
      }
      return { monthKey, dayKey, byTargetId, source: 'server-inline' }
    }

    const store = readPreviewStore(monthKey)
    for (let i = 0; i < ids.length; i++) {
      const key = ids[i]
      const inline = extractInlineLikeInfo(rowsById[key])
      const storedCount = toNonNegativeInt(store.counts[key])
      const count = storedCount !== null
        ? storedCount
        : (inline.hasCount ? inline.likeCount : 0)
      const likedToday = isLikedTodayInStore(store, userId, key, dayKey) || inline.likedToday
      byTargetId[key] = {
        likeCount: count,
        likedToday: Boolean(likedToday)
      }
    }
    return { monthKey, dayKey, byTargetId, source: 'preview' }
  }

  function parseSummaryPayload(data, ids) {
    const byTargetId = Object.create(null)
    for (let i = 0; i < ids.length; i++) {
      byTargetId[ids[i]] = { likeCount: 0, likedToday: false }
    }
    if (!data || typeof data !== 'object') return byTargetId

    if (Array.isArray(data.items)) {
      for (let i = 0; i < data.items.length; i++) {
        const item = data.items[i]
        if (!item) continue
        const uid = hasValue(item.target_user_id)
          ? item.target_user_id
          : (hasValue(item.user_id) ? item.user_id : item.userId)
        if (!hasValue(uid)) continue
        const key = String(uid)
        const count = toNonNegativeInt(hasValue(item.like_count) ? item.like_count : item.likeCount)
        const liked = toBoolFlag(item.liked_today !== undefined ? item.liked_today : item.likedToday)
        byTargetId[key] = {
          likeCount: count !== null ? count : 0,
          likedToday: liked
        }
      }
      return byTargetId
    }

    if (data.byTargetId && typeof data.byTargetId === 'object') {
      Object.keys(data.byTargetId).forEach(key => {
        const entry = data.byTargetId[key] || {}
        const count = toNonNegativeInt(hasValue(entry.like_count) ? entry.like_count : entry.likeCount)
        const liked = toBoolFlag(entry.liked_today !== undefined ? entry.liked_today : entry.likedToday)
        byTargetId[String(key)] = {
          likeCount: count !== null ? count : 0,
          likedToday: liked
        }
      })
      return byTargetId
    }

    if (data.counts && typeof data.counts === 'object') {
      const likedSet = Object.create(null)
      const likedList = Array.isArray(data.likedTargetIds) ? data.likedTargetIds : (Array.isArray(data.liked_target_ids) ? data.liked_target_ids : [])
      for (let i = 0; i < likedList.length; i++) {
        likedSet[String(likedList[i])] = true
      }
      for (let i = 0; i < ids.length; i++) {
        const key = ids[i]
        const count = toNonNegativeInt(data.counts[key])
        byTargetId[key] = {
          likeCount: count !== null ? count : 0,
          likedToday: Boolean(likedSet[key])
        }
      }
    }

    return byTargetId
  }

  function sendRequest(endpoint, data) {
    return new Promise((resolve, reject) => {
      const send = options.request || require('./util.js').request
      send(endpoint, 'POST', data, '', res => {
        const body = res && res.data
        const statusOk = !res || res.statusCode === undefined || (Number.isInteger(res.statusCode) && res.statusCode >= 200 && res.statusCode < 300)
        if (!statusOk || !body || body.success !== true) {
          const code = body && body.code
          const message = (body && (body.error || body.message || body.msg)) || '点赞同步失败，请稍后重试'
          reject(failure(message, code, {
            likeCount: toNonNegativeInt(body && body.data && (body.data.like_count !== undefined ? body.data.like_count : body.data.likeCount))
          }))
          return
        }
        resolve(body.data || {})
      }, () => {
        reject(failure('网络连接失败，请稍后重试', 'NETWORK_ERROR'))
      })
    })
  }

  function loginCode() {
    return new Promise((resolve) => {
      const api = sdk()
      if (!api || typeof api.login !== 'function') {
        resolve('')
        return
      }
      api.login({
        success: res => resolve((res && res.code) || ''),
        fail: () => resolve('')
      })
    })
  }

  async function loadSummary(params = {}) {
    const userId = Number(params.userId) || 0
    const monthKey = params.monthKey || getMonthKey(getNow())
    const dayKey = params.dayKey || getDayKey(getNow())
    const ids = normalizeTargetIds(params.targetIds)

    if (!config.enabled) {
      return getCachedSummary({ userId, targetIds: ids, rows: params.rows, monthKey, dayKey })
    }

    if (ids.length === 0) {
      return { monthKey, dayKey, byTargetId: {}, source: 'server' }
    }

    const data = await sendRequest(config.summaryEndpoint, {
      userId: userId,
      targetIds: ids.join(','),
      month: monthKey,
      day: dayKey
    })

    return {
      monthKey: data.month || monthKey,
      dayKey: data.day || dayKey,
      byTargetId: parseSummaryPayload(data, ids),
      source: 'server'
    }
  }

  async function likeRunner(params = {}) {
    const userId = Number(params.userId) || 0
    const targetKey = hasValue(params.targetUserId) ? String(params.targetUserId).trim() : ''
    const monthKey = params.monthKey || getMonthKey(getNow())
    const dayKey = params.dayKey || getDayKey(getNow())

    if (!(userId > 0)) {
      throw failure('请先登录后再点赞', 'LOGIN_REQUIRED')
    }
    if (!targetKey) {
      throw failure('跑友信息无效', 'INVALID_TARGET')
    }
    if (!config.allowSelfLike && String(userId) === targetKey) {
      throw failure('不能给自己点赞', 'SELF_LIKE_NOT_ALLOWED')
    }
    if (params.hasRunDistance === false) {
      throw failure('仅有跑量跑友可点赞', 'NO_RUN_DISTANCE')
    }
    if (params.rank !== undefined && params.rank !== null && !(Number(params.rank) >= 1 && Number(params.rank) <= 3)) {
      throw failure('仅前三名可点赞，已保留其本月获赞', 'RANK_NOT_ELIGIBLE')
    }

    if (!config.enabled) {
      const store = readPreviewStore(monthKey)
      if (isLikedTodayInStore(store, userId, targetKey, dayKey)) {
        const currentCount = toNonNegativeInt(store.counts[targetKey])
        throw failure('今天已经点过赞了', 'ALREADY_LIKED_TODAY', {
          likeCount: currentCount !== null ? currentCount : 0
        })
      }
      const prevCount = toNonNegativeInt(store.counts[targetKey]) || 0
      const nextCount = prevCount + 1
      store.counts[targetKey] = nextCount

      const viewerKey = String(userId)
      const prevViewer = store.dailyByViewer[viewerKey]
      const prevTargets = (prevViewer && prevViewer.day === dayKey && Array.isArray(prevViewer.targetIds))
        ? prevViewer.targetIds.slice()
        : []
      if (prevTargets.indexOf(targetKey) === -1) {
        prevTargets.push(targetKey)
      }
      store.dailyByViewer[viewerKey] = {
        day: dayKey,
        targetIds: prevTargets
      }
      writePreviewStore(monthKey, store)
      return {
        monthKey,
        dayKey,
        targetUserId: targetKey,
        likeCount: nextCount,
        likedToday: true,
        source: 'preview'
      }
    }

    const code = await loginCode()
    const payload = {
      userId: userId,
      targetUserId: targetKey,
      month: monthKey,
      day: dayKey,
      code: code
    }
    if (params.rank !== undefined && params.rank !== null) {
      payload.rank = Number(params.rank)
    }
    const data = await sendRequest(config.likeEndpoint, payload)
    const parsedCount = toNonNegativeInt(
      hasValue(data.like_count) ? data.like_count : data.likeCount
    )
    return {
      monthKey: data.month || monthKey,
      dayKey: data.day || dayKey,
      targetUserId: targetKey,
      likeCount: parsedCount !== null ? parsedCount : 1,
      likedToday: data.liked_today !== undefined ? toBoolFlag(data.liked_today) : true,
      source: 'server'
    }
  }

  return {
    isServerEnabled: () => Boolean(config.enabled),
    getMonthKey: () => getMonthKey(getNow()),
    getDayKey: () => getDayKey(getNow()),
    getCachedSummary,
    loadSummary,
    likeRunner
  }
}

function resolveRowLikeState(params = {}) {
  const isMonthRanking = Boolean(params.isMonthRanking)
  const hasRunDistance = Boolean(params.hasRunDistance)
  const rank = Number(params.rank)
  const isMe = Boolean(params.isMe)
  const count = Math.max(0, toNonNegativeInt(params.likeCount) || 0)
  const liked = Boolean(params.likedToday)
  const isTopThree = Number.isFinite(rank) && rank >= 1 && rank <= 3

  if (!isMonthRanking || !hasRunDistance) {
    return {
      likeCount: count,
      likedToday: liked,
      isTopThree: isTopThree,
      showLike: false,
      canLike: false,
      likePreserved: false
    }
  }

  const hasLikes = count > 0
  const showLike = isMe ? hasLikes : (isTopThree || hasLikes)
  const canLike = !isMe && isTopThree && !liked
  const likePreserved = !isTopThree && hasLikes

  return {
    likeCount: count,
    likedToday: liked,
    isTopThree: isTopThree,
    showLike: showLike,
    canLike: canLike,
    likePreserved: likePreserved
  }
}

module.exports = {
  STORAGE_PREFIX,
  getMonthKey,
  getDayKey,
  extractInlineLikeInfo,
  resolveRowLikeState,
  createService
}

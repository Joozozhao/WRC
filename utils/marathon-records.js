const ARCHIVE_PAGE_SIZE = 10
const MEDIA_ORIGIN = 'https://applet.51welink.com'
const LOCAL_ARCHIVE_PREFIX = 'wrc-marathon-custom-v1:'
const FULL_MARATHON_KM = 42.195
const HALF_MARATHON_KM = 21.0975
const MIN_PACE_SECONDS = 120
const MAX_PACE_SECONDS = 1200

function raceDay(value) {
  const match = /^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})(?=日|T|\s|$)/.exec(String(value || '').trim())
  if (!match) return ''
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date.toISOString().slice(0, 10) : ''
}

function formatRaceDate(value) {
  const day = raceDay(value)
  if (day) return day.replace(/-/g, '.')
  return String(value || '').trim()
}

function classifyRaceType(projectType, eventsType) {
  const primary = String(projectType || '').trim()
  const fallback = primary || String(eventsType || '').trim()
  if (!fallback) return 'other'
  if (/全程|全马/.test(fallback) || /(?:^|[^0-9])42(?:\.195)?\s*(?:km|k|公里)/i.test(fallback)) {
    return 'full'
  }
  if (/半程|半马/.test(fallback) || /(?:^|[^0-9])21(?:\.0975|\.1)?\s*(?:km|k|公里)/i.test(fallback)) {
    return 'half'
  }
  return 'other'
}

function parseScoreSeconds(score) {
  const text = String(score || '').trim()
  const match = /^(\d{1,2}):([0-5]\d):([0-5]\d)(?:\.\d+)?$/.exec(text)
  if (!match) return 0
  const total = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
  return total > 0 ? total : 0
}

function formatAveragePace(score, raceCategory) {
  const km = raceCategory === 'full' ? FULL_MARATHON_KM : (raceCategory === 'half' ? HALF_MARATHON_KM : 0)
  if (!km) return ''
  const totalSeconds = parseScoreSeconds(score)
  if (!totalSeconds) return ''
  const secPerKm = Math.round(totalSeconds / km)
  if (secPerKm < MIN_PACE_SECONDS || secPerKm > MAX_PACE_SECONDS) return ''
  const mins = Math.floor(secPerKm / 60)
  const secs = secPerKm % 60
  return mins + "'" + (secs < 10 ? '0' : '') + secs + '"/km'
}

function countSplitPoints(detailKm) {
  if (!Array.isArray(detailKm)) return 0
  return detailKm.reduce((sum, group) => {
    const names = group && Array.isArray(group.name) ? group.name : []
    return sum + names.length
  }, 0)
}

function normalizeFinishTime(value) {
  const cleaned = String(value || '').trim().replace(/：/g, ':')
  const match = /^(\d{1,2}):([0-5]\d):([0-5]\d)(?:\.\d+)?$/.exec(cleaned)
  if (!match) return ''
  const hours = Number(match[1])
  const mins = Number(match[2])
  const secs = Number(match[3])
  if (hours === 0 && mins === 0 && secs === 0) return ''
  return (hours < 10 ? '0' : '') + hours + ':' + match[2] + ':' + match[3]
}

function normalizeProjectType(value) {
  const text = String(value || '').trim()
  if (!text) return ''
  if (/全程|全马/.test(text)) return '全程马拉松'
  if (/半程|半马/.test(text)) return '半程马拉松'
  return text
}

function resolveMediaUrl(raw, mediaOrigin = MEDIA_ORIGIN) {
  const path = typeof raw === 'string' ? raw.trim() : ''
  if (!path) return ''
  const origin = mediaOrigin.replace(/\/+$/, '')
  const originHost = origin.replace(/^https:/i, '')
  const legacyPath = path.replace(/^http:/i, '')
  if (originHost !== origin && legacyPath.toLowerCase().startsWith(originHost.toLowerCase() + '/')) {
    return origin + legacyPath.slice(originHost.length)
  }
  if (/^https?:\/\//i.test(path)) return path
  if (/^\/(?!\/)/.test(path)) return origin + path
  return ''
}

function parseCertificateOcr(rawResponse, mediaOrigin = MEDIA_ORIGIN) {
  let body = rawResponse
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body)
    } catch (error) {
      return {}
    }
  }
  if (!body || typeof body !== 'object') return {}
  const data = body.data && typeof body.data === 'object' ? body.data : body
  if (!data || typeof data !== 'object') return {}

  const img = resolveMediaUrl(body.data, mediaOrigin)
    || resolveMediaUrl(data.img || data.proof_url || data.proofUrl || data.url, mediaOrigin)
  const marathonName = String(
    data.marathon_name || data.marathonName || data.race_name || data.raceName || data.name || data.title || ''
  ).trim()
  const projectType = normalizeProjectType(data.project_type || data.projectType || data.project || data.item)
  const eventsType = String(data.events_type || data.eventsType || data.event_type || data.eventType || data.level || '').trim()
  const playingTime = raceDay(data.playing_time || data.playingTime || data.race_date || data.raceDate || data.date)
  const accurateScore = normalizeFinishTime(
    data.accurate_score || data.accurateScore || data.net_time || data.netTime || data.chip_time || data.chipTime || data.score
  )
  const gunshotScore = normalizeFinishTime(
    data.gunshot_score || data.gunshotScore || data.gun_time || data.gunTime
  )
  const rawPb = data.is_pb !== undefined ? data.is_pb : data.isPb
  const pbValue = rawPb == null ? '' : String(rawPb).trim().toLowerCase()
  let isPb
  if (pbValue === '1' || pbValue === 'true') isPb = 1
  else if (pbValue === '0' || pbValue === 'false') isPb = 0

  return {
    img,
    marathon_name: marathonName,
    project_type: projectType,
    events_type: eventsType,
    playing_time: playingTime,
    accurate_score: accurateScore,
    gunshot_score: gunshotScore,
    is_pb: isPb
  }
}

function certificateUrl(value) {
  const url = resolveMediaUrl(value)
  return /^https:\/\//i.test(url) ? url : ''
}

const MARATHON_MEDIA_META = {
  certificate: { type: 'certificate', label: '成绩证书', subtitle: 'RACE CERTIFICATE' },
  checkin: { type: 'checkin', label: '打卡截图', subtitle: 'RUN CHECK-IN' },
  portrait: { type: 'portrait', label: '赛场美照', subtitle: 'RACE MOMENT' }
}

const DECK_SLOTS = ['front', 'mid', 'back']

function recordCertificateUrl(record) {
  return certificateUrl(record.proof_url) || certificateUrl(record.proofUrl)
}

function resolvePhotoSlot(record, serverRaw, localPath) {
  const serverUrl = certificateUrl(serverRaw)
  const local = String(localPath || '').trim()
  return (record.is_local ? local : '') || serverUrl || local || ''
}

function decorateArchiveRecord(record, proofImage = '', extraImages = null) {
  const key = recordKey(record)
  const raceCategory = classifyRaceType(record.project_type, record.events_type)
  const accurateScore = String(record.accurate_score || '').trim()
  const gunshotScore = String(record.gunshot_score || '').trim()
  const primaryScore = accurateScore || gunshotScore || '—'
  const primaryScoreLabel = accurateScore ? '净计时' : (gunshotScore ? '枪声计时' : '完赛成绩')
  const secondaryScore = accurateScore && gunshotScore ? gunshotScore : ''
  const raceTypeLabel = String(record.project_type || '').trim()
    || (raceCategory === 'full' ? '全程马拉松' : (raceCategory === 'half' ? '半程马拉松' : ''))
  const serverProof = recordCertificateUrl(record)
  const resolvedProof = (record.is_local ? proofImage : '') || serverProof || proofImage || record.local_proof_path || ''
  const extras = extraImages && typeof extraImages === 'object' ? extraImages : {}
  const checkinImage = resolvePhotoSlot(record, record.checkin_url || record.checkinUrl, extras.checkin || record.local_checkin_path)
  const portraitImage = resolvePhotoSlot(record, record.portrait_url || record.portraitUrl, extras.portrait || record.local_portrait_path)
  const mediaItems = [
    { ...MARATHON_MEDIA_META.certificate, url: resolvedProof },
    { ...MARATHON_MEDIA_META.checkin, url: checkinImage },
    { ...MARATHON_MEDIA_META.portrait, url: portraitImage }
  ]
    .filter(item => Boolean(item.url))
    .map((item, idx) => ({ ...item, slot: DECK_SLOTS[idx] || 'back' }))
  return {
    ...record,
    proofKey: key,
    proofImage: resolvedProof,
    checkinImage,
    portraitImage,
    hasPortrait: Boolean(portraitImage),
    mediaItems,
    mediaCount: mediaItems.length,
    mediaFrontLabel: mediaItems[0] ? mediaItems[0].label : '成绩证书',
    mediaFrontImage: mediaItems[0] ? mediaItems[0].url : '',
    isPb: Number(record.is_pb) === 1,
    raceCategory,
    raceTypeLabel,
    raceDateDisplay: formatRaceDate(record.playing_time),
    primaryScore,
    primaryScoreLabel,
    secondaryScore,
    avgPace: formatAveragePace(accurateScore || gunshotScore, raceCategory),
    splitCount: countSplitPoints(record.detail_km),
    hasScore: Boolean(accurateScore || gunshotScore)
  }
}

function recordKey(record) {
  const id = record.result_id || record.marathon_result_id || record.id
  if (id && String(id) !== '0') return 'id:' + id
  return 'race:' + JSON.stringify([
    record.marathon_name || '', raceDay(record.playing_time) || record.playing_time || '', record.project_type || ''
  ])
}

function mergeRecords(records, entries) {
  const seen = new Set(records.map(recordKey))
  const added = entries.filter(record => {
    if (!record || typeof record !== 'object' || !record.marathon_name) return false
    const key = recordKey(record)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return records.concat(added)
}

const ARCHIVE_CATEGORY_ORDER = { full: 0, half: 1, other: 2 }

function buildHeroAlbum(decoratedRecords, maxCount = 3) {
  if (!Array.isArray(decoratedRecords) || maxCount <= 0) return []
  const seen = new Set()
  const candidates = []

  for (let i = 0; i < decoratedRecords.length; i++) {
    const item = decoratedRecords[i]
    if (!item || !item.proofImage || !item.proofKey || seen.has(item.proofKey)) continue
    seen.add(item.proofKey)
    candidates.push({
      item,
      day: raceDay(item.playing_time),
      catOrder: Object.prototype.hasOwnProperty.call(ARCHIVE_CATEGORY_ORDER, item.raceCategory)
        ? ARCHIVE_CATEGORY_ORDER[item.raceCategory]
        : 2
    })
  }

  if (candidates.length === 0) return []

  const pbItems = candidates
    .filter(entry => Boolean(entry.item.isPb))
    .sort((a, b) => (a.catOrder !== b.catOrder ? a.catOrder - b.catOrder : b.day.localeCompare(a.day)))
  const otherItems = candidates
    .filter(entry => !entry.item.isPb)
    .sort((a, b) => b.day.localeCompare(a.day))

  const selected = []
  const pickedKeys = new Set()
  const addEntry = entry => {
    if (!entry || selected.length >= maxCount || pickedKeys.has(entry.item.proofKey)) return
    pickedKeys.add(entry.item.proofKey)
    selected.push(entry.item)
  }

  pbItems.slice(0, 2).forEach(addEntry)
  otherItems.slice(0, 1).forEach(addEntry)
  pbItems.slice(2).forEach(addEntry)
  otherItems.slice(1).forEach(addEntry)

  const formatAlbumItem = (record, slot) => ({
    proofKey: record.proofKey,
    proofImage: record.proofImage,
    marathonName: record.marathon_name || '',
    score: record.primaryScore || '—',
    isPb: Boolean(record.isPb),
    raceCategory: record.raceCategory || 'other',
    slot
  })

  if (selected.length === 1) {
    return [formatAlbumItem(selected[0], 'solo')]
  }
  if (selected.length === 2) {
    return [formatAlbumItem(selected[1], 'back'), formatAlbumItem(selected[0], 'front')]
  }
  return [
    formatAlbumItem(selected[1], 'left'),
    formatAlbumItem(selected[0], 'center'),
    formatAlbumItem(selected[2], 'right')
  ]
}

function buildProfileHeroShowcase(records, images) {
  if (!Array.isArray(records) || records.length === 0) {
    return { mode: '', items: [] }
  }
  const seen = new Set()
  const entries = []
  const hasImageMap = images !== undefined

  for (let i = 0; i < records.length; i++) {
    const raw = records[i]
    if (!raw || typeof raw !== 'object') continue
    const key = raw.proofKey || recordKey(raw)
    if (!key || seen.has(key)) continue
    seen.add(key)
    const img = hasImageMap ? ((images && typeof images === 'object' ? images[key] : '') || '') : (raw.proofImage || '')
    const item = decorateArchiveRecord(raw, img)
    entries.push({
      item,
      idx: i,
      day: raceDay(item.playing_time),
      seconds: parseScoreSeconds(item.accurate_score || item.gunshot_score),
      createdAt: Number(item.created_at) || 0
    })
  }

  const pbEntries = entries.filter(entry => entry.item.isPb && entry.item.hasScore)
  if (pbEntries.length > 0) {
    const comparePb = (a, b) => {
      if (a.seconds > 0 && b.seconds > 0 && a.seconds !== b.seconds) return a.seconds - b.seconds
      if ((a.seconds > 0) !== (b.seconds > 0)) return a.seconds > 0 ? -1 : 1
      if (a.day !== b.day) return b.day.localeCompare(a.day)
      if (a.createdAt !== b.createdAt) return b.createdAt - a.createdAt
      return a.idx - b.idx
    }
    const fullBest = pbEntries.filter(entry => entry.item.raceCategory === 'full').sort(comparePb)[0]
    const halfBest = pbEntries.filter(entry => entry.item.raceCategory === 'half').sort(comparePb)[0]
    const picked = []
    if (fullBest) picked.push(fullBest.item)
    if (halfBest) picked.push(halfBest.item)
    if (picked.length < 2) {
      const others = pbEntries.filter(entry => entry.item.raceCategory === 'other').sort(comparePb)
      for (let i = 0; i < others.length && picked.length < 2; i++) {
        picked.push(others[i].item)
      }
    }
    if (picked.length > 0) {
      return {
        mode: 'pb',
        items: picked.map(item => ({
          proofKey: item.proofKey,
          marathonName: item.marathon_name || '',
          score: item.primaryScore,
          avgPace: item.avgPace || '',
          date: item.raceDateDisplay || '',
          raceCategory: item.raceCategory || 'other',
          pbLabel: item.raceCategory === 'full' ? '全马 PB' : (item.raceCategory === 'half' ? '半马 PB' : 'PB'),
          proofImage: item.proofImage || '',
          hasProof: Boolean(item.proofImage),
          isPb: true
        }))
      }
    }
  }

  const certEntries = entries
    .filter(entry => Boolean(entry.item.proofImage))
    .sort((a, b) => {
      if (a.day !== b.day) return b.day.localeCompare(a.day)
      if (a.createdAt !== b.createdAt) return b.createdAt - a.createdAt
      return a.idx - b.idx
    })
    .slice(0, 2)
    .map(entry => entry.item)

  if (certEntries.length === 0) {
    return { mode: '', items: [] }
  }

  const formatCertItem = (record, slot) => ({
    proofKey: record.proofKey,
    proofImage: record.proofImage,
    marathonName: record.marathon_name || '',
    score: record.primaryScore || '—',
    date: record.raceDateDisplay || '',
    raceCategory: record.raceCategory || 'other',
    hasProof: true,
    isPb: false,
    slot
  })

  return {
    mode: 'certificates',
    items: certEntries.length === 1
      ? [formatCertItem(certEntries[0], 'solo')]
      : [formatCertItem(certEntries[1], 'back'), formatCertItem(certEntries[0], 'front')]
  }
}

function localArchiveKey(userId) {
  return LOCAL_ARCHIVE_PREFIX + userId
}

function getLocalRecords(userId) {
  const uid = Number(userId)
  if (!(uid > 0) || typeof wx === 'undefined' || typeof wx.getStorageSync !== 'function') return []
  try {
    const saved = wx.getStorageSync(localArchiveKey(uid))
    return Array.isArray(saved) ? saved.filter(item => item && typeof item === 'object' && item.marathon_name) : []
  } catch (error) {
    return []
  }
}

function createLocalRecordId() {
  return 'local-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)
}

function saveLocalRecord(userId, input) {
  const uid = Number(userId)
  if (!(uid > 0)) throw new Error('请先登录后保存')
  if (!input || !String(input.marathon_name || '').trim()) throw new Error('请填写赛事名称')
  const accurateScore = normalizeFinishTime(input.accurate_score)
  const gunshotScore = normalizeFinishTime(input.gunshot_score)
  if (!accurateScore && !gunshotScore) throw new Error('请填写完赛成绩')
  const record = {
    id: input.id || createLocalRecordId(),
    marathon_name: String(input.marathon_name || '').trim(),
    project_type: normalizeProjectType(input.project_type),
    events_type: String(input.events_type || '').trim(),
    playing_time: raceDay(input.playing_time) || String(input.playing_time || '').trim(),
    accurate_score: accurateScore,
    gunshot_score: gunshotScore,
    is_pb: Number(input.is_pb) === 1 ? 1 : 0,
    detail_km: [],
    proof_url: String(input.proof_url || '').trim(),
    local_proof_path: String(input.local_proof_path || '').trim(),
    is_local: true,
    created_at: Date.now()
  }
  const existing = getLocalRecords(uid).filter(item => recordKey(item) !== recordKey(record))
  const next = [record].concat(existing)
  if (typeof wx !== 'undefined' && typeof wx.setStorageSync === 'function') {
    wx.setStorageSync(localArchiveKey(uid), next)
  }
  return record
}

function mergeArchiveWithLocal(serverRecords, localRecords) {
  const locals = Array.isArray(localRecords) ? localRecords : []
  const servers = Array.isArray(serverRecords) ? serverRecords : []
  const merged = mergeRecords(locals, servers)
  return merged
    .map((record, idx) => ({ record, idx, day: raceDay(record.playing_time) }))
    .sort((a, b) => {
      if (a.day !== b.day) return b.day.localeCompare(a.day)
      const aCreated = Number(a.record.created_at) || 0
      const bCreated = Number(b.record.created_at) || 0
      if (aCreated !== bCreated) return bCreated - aCreated
      return a.idx - b.idx
    })
    .map(entry => entry.record)
}

function summarizeWithLocal(serverTotals, localRecords, serverRecords) {
  const base = serverTotals || {}
  const serverKeys = new Set((Array.isArray(serverRecords) ? serverRecords : []).map(recordKey))
  const extraLocals = (Array.isArray(localRecords) ? localRecords : [])
    .filter(item => item && !serverKeys.has(recordKey(item)))
  let wholeTotal = Number(base.wholeTotal) || 0
  let halfTotal = Number(base.halfTotal) || 0
  for (let i = 0; i < extraLocals.length; i++) {
    const category = classifyRaceType(extraLocals[i].project_type, extraLocals[i].events_type)
    if (category === 'full') wholeTotal += 1
    else if (category === 'half') halfTotal += 1
  }
  const baseTotal = Number(base.total) || 0
  const dataTotal = Math.max(baseTotal, wholeTotal + halfTotal) + extraLocals.length
  const finalWhole = baseTotal > 0 ? wholeTotal : wholeTotal
  const computedTotal = (baseTotal > 0 ? baseTotal : (Array.isArray(serverRecords) ? serverRecords.length : 0)) + extraLocals.length
  const totalOut = Math.max(computedTotal, finalWhole + halfTotal)
  return {
    dataTotal: totalOut,
    wholeTotal: finalWhole,
    halfTotal,
    otherTotal: Math.max(0, totalOut - finalWhole - halfTotal)
  }
}

function loadArchivePage(request, userId, page) {
  return new Promise((resolve, reject) => {
    request('user/marathons', 'POST', { userId, page }, '', response => {
      const body = response && response.data
      if (body && body.success && Array.isArray(body.data)) resolve(body.data)
      else reject(new Error('成绩暂时无法加载'))
    }, reject)
  })
}

async function loadArchiveCertificate(request, userId, key) {
  const seen = new Set()
  for (let page = 1; ; page += 1) {
    const records = await loadArchivePage(request, userId, page)
    const count = seen.size
    for (const record of records) {
      if (!record || !record.marathon_name) continue
      const currentKey = recordKey(record)
      if (currentKey === key) return recordCertificateUrl(record)
      seen.add(currentKey)
    }
    if (records.length < ARCHIVE_PAGE_SIZE || seen.size === count) return ''
  }
}

function replaceArchiveCertificate(records, key, image) {
  const proofUrl = certificateUrl(image)
  if (!Array.isArray(records)) return records
  return records.map(record => recordKey(record) === key ? { ...record, proof_url: proofUrl, proofUrl: '' } : record)
}

module.exports = {
  ARCHIVE_PAGE_SIZE,
  recordKey,
  mergeRecords,
  buildHeroAlbum,
  buildProfileHeroShowcase,
  loadArchivePage,
  loadArchiveCertificate,
  replaceArchiveCertificate,
  certificateUrl,
  formatRaceDate,
  classifyRaceType,
  parseScoreSeconds,
  formatAveragePace,
  countSplitPoints,
  normalizeFinishTime,
  normalizeProjectType,
  parseCertificateOcr,
  decorateArchiveRecord,
  MARATHON_MEDIA_META,
  getLocalRecords,
  createLocalRecordId,
  saveLocalRecord,
  mergeArchiveWithLocal,
  summarizeWithLocal
}

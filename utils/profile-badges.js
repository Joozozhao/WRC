function getGenderLabel(value) {
  const normalized = value === undefined || value === null ? '' : String(value).trim()
  if (normalized === '1' || normalized === '男') return '男'
  if (normalized === '2' || normalized === '女') return '女'
  return ''
}

function getGenderType(value) {
  const label = getGenderLabel(value)
  if (label === '男') return 'male'
  if (label === '女') return 'female'
  return ''
}

function getRunTypeBadge(record) {
  if (!record || typeof record !== 'object') return { label: '', type: '' }
  const rawId = record.acty_id
  if (rawId !== undefined && rawId !== null && String(rawId).trim() !== '') {
    const idNum = Number(rawId)
    if (Number.isFinite(idNum)) {
      return idNum > 0
        ? { label: '团跑', type: 'group' }
        : { label: '日常跑', type: 'daily' }
    }
  }
  const rawType = typeof record.acty_type === 'string' ? record.acty_type.trim() : ''
  if (rawType === '团跑') return { label: '团跑', type: 'group' }
  if (rawType === '日常跑') return { label: '日常跑', type: 'daily' }
  return { label: '', type: '' }
}

function getRegionLabel(profile) {
  if (!profile) return ''
  const value = profile.address || profile.region || profile.city || profile.province || ''
  return typeof value === 'string' ? value.trim() : ''
}

const FULL_MARATHON_KEYS = [
  'wholeTotal',
  'whole_total',
  'fullTotal',
  'full_total',
  'fullMarathonTotal',
  'full_marathon_total'
]

const HALF_MARATHON_KEYS = [
  'halfTotal',
  'half_total',
  'halfMarathonTotal',
  'half_marathon_total'
]

function pickFirstDefined(source, keys) {
  for (let i = 0; i < keys.length; i++) {
    const val = source[keys[i]]
    if (val !== undefined && val !== null && val !== '') {
      return val
    }
  }
  return undefined
}

function toTruthyFlag(value) {
  return value === true || value === 1 || value === '1' || value === 'true'
}

function resolveMarathonStatus(source) {
  if (!source || typeof source !== 'object') {
    return { known: false, hasFullMarathon: false, hasHalfMarathon: false }
  }
  const wholeRaw = pickFirstDefined(source, FULL_MARATHON_KEYS)
  const halfRaw = pickFirstDefined(source, HALF_MARATHON_KEYS)
  const boolFull = pickFirstDefined(source, ['hasFullMarathon', 'has_full_marathon'])
  const boolHalf = pickFirstDefined(source, ['hasHalfMarathon', 'has_half_marathon'])

  const known =
    wholeRaw !== undefined ||
    halfRaw !== undefined ||
    boolFull !== undefined ||
    boolHalf !== undefined

  const wholeNum = Number(wholeRaw)
  const halfNum = Number(halfRaw)
  const hasFullMarathon = toTruthyFlag(boolFull) || (Number.isFinite(wholeNum) && wholeNum > 0)
  const hasHalfMarathon =
    !hasFullMarathon && (toTruthyFlag(boolHalf) || (Number.isFinite(halfNum) && halfNum > 0))
  return {
    known: known,
    hasFullMarathon: hasFullMarathon,
    hasHalfMarathon: hasHalfMarathon
  }
}

const HALF_MARATHON_CHECKIN_KM = 21
const FULL_MARATHON_CHECKIN_KM = 42

function isRejectedCheckin(record) {
  if (!record || typeof record !== 'object') return true
  if (record.state === undefined || record.state === null || record.state === '') {
    return false
  }
  return Number(record.state) === 2
}

function readCheckinDistance(record) {
  if (!record || typeof record !== 'object') return NaN
  const raw = record.distance
  if (raw === undefined || raw === null || raw === '') return NaN
  const num = Number(raw)
  return Number.isFinite(num) && num > 0 ? num : NaN
}

/**
 * 依据历史打卡记录判断半马（单次 >= 21km）与全马（单次 >= 42km）徽标。
 * 全马与半马互斥：只要有过全马打卡，不再显示半马；审核驳回（state === 2）的记录不计入。
 */
function resolveCheckinMarathonStatus(records, initialStatus) {
  let hasFullMarathon = Boolean(initialStatus && initialStatus.hasFullMarathon)
  let hasHalfMarathon = !hasFullMarathon && Boolean(initialStatus && initialStatus.hasHalfMarathon)

  if (Array.isArray(records) && !hasFullMarathon) {
    for (let i = 0; i < records.length; i++) {
      const record = records[i]
      if (isRejectedCheckin(record)) continue
      const distance = readCheckinDistance(record)
      if (!Number.isFinite(distance)) continue
      if (distance >= FULL_MARATHON_CHECKIN_KM) {
        hasFullMarathon = true
        hasHalfMarathon = false
        break
      }
      if (distance >= HALF_MARATHON_CHECKIN_KM) {
        hasHalfMarathon = true
      }
    }
  }

  return {
    hasFullMarathon: hasFullMarathon,
    hasHalfMarathon: hasHalfMarathon
  }
}

function addProfileBadges(profile) {
  const safeProfile = profile && typeof profile === 'object' ? profile : {}
  const marathon = resolveMarathonStatus(safeProfile)
  return Object.assign({}, safeProfile, {
    genderLabel: getGenderLabel(safeProfile.sex),
    genderType: getGenderType(safeProfile.sex),
    regionLabel: getRegionLabel(safeProfile),
    hasFullMarathon: marathon.hasFullMarathon,
    hasHalfMarathon: marathon.hasHalfMarathon
  })
}

module.exports = {
  HALF_MARATHON_CHECKIN_KM,
  FULL_MARATHON_CHECKIN_KM,
  getGenderLabel,
  getGenderType,
  getRunTypeBadge,
  getRegionLabel,
  resolveMarathonStatus,
  resolveCheckinMarathonStatus,
  addProfileBadges
}

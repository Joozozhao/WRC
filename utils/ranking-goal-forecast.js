const TOTAL_MILESTONES = [
  50, 100, 200, 300, 500, 800,
  1000, 1500, 2000, 2500, 3000, 4000, 5000, 6000, 8000, 10000
]

function parseNonNegativeNumber(value) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') {
    return null
  }
  const num = Number(value)
  return Number.isFinite(num) && num >= 0 ? num : null
}

function nextTotalMilestone(totalKm) {
  const current = Math.max(0, Math.floor(Number(totalKm) || 0))
  for (let i = 0; i < TOTAL_MILESTONES.length; i++) {
    if (TOTAL_MILESTONES[i] > current) return TOTAL_MILESTONES[i]
  }
  if (current < 20000) {
    return Math.floor(current / 2000) * 2000 + 2000
  }
  return Math.floor(current / 5000) * 5000 + 5000
}

function formatCompactKm(km) {
  if (km === null || km === undefined || !Number.isFinite(Number(km))) return '—'
  const val = Math.round(Number(km))
  if (val < 100000) return String(val)
  return String(Math.round(val / 1000) / 10) + '万'
}

function formatGroupedKm(km, decimals = 0) {
  if (km === null || km === undefined || !Number.isFinite(Number(km))) return '—'
  const precision = decimals > 0 ? decimals : 0
  const fixed = Number(km).toFixed(precision)
  const parts = fixed.split('.')
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return parts.join('.')
}

function clampProgress(current, target) {
  if (!(target > 0) || !(current > 0)) return 0
  return Math.min(100, Math.max(0, Math.round((current / target) * 100)))
}

function buildRankingGoalForecasts(stats, now = new Date()) {
  const monthKm = parseNonNegativeNumber(stats && stats.monthKm)
  const yearKm = parseNonNegativeNumber(stats && stats.yearKm)
  const totalKm = parseNonNegativeNumber(stats && stats.totalKm)
  const yearFallbackDone = Boolean(stats && stats.yearFallbackDone)

  if (monthKm === null && yearKm === null && totalKm === null) {
    return null
  }

  const nowDate = now instanceof Date && !isNaN(now.getTime()) ? now : new Date()
  const y = nowDate.getFullYear()
  const m = nowDate.getMonth()
  const dayOfMonth = Math.max(1, nowDate.getDate())
  const daysInMonth = new Date(y, m + 1, 0).getDate()
  const remDays = Math.max(0, daysInMonth - dayOfMonth)

  const utcToday = Date.UTC(y, m, dayOfMonth)
  const utcYearStart = Date.UTC(y, 0, 1)
  const utcNextYearStart = Date.UTC(y + 1, 0, 1)
  const dayOfYear = Math.max(1, Math.round((utcToday - utcYearStart) / 86400000) + 1)
  const daysInYear = Math.round((utcNextYearStart - utcYearStart) / 86400000)
  const remYearDays = Math.max(0, daysInYear - dayOfYear)

  const curMonthKm = monthKm !== null ? monthKm : 0
  const priorMonths = m
  const baselineMonthlyKm = priorMonths >= 1 && yearKm !== null
    ? Math.max(0, yearKm - curMonthKm) / priorMonths
    : 0
  const baseDaily = baselineMonthlyKm > 0 ? baselineMonthlyKm / daysInMonth : 0
  const monthWeight = dayOfMonth / daysInMonth

  let monthTargetKm
  let monthIsStarter = false
  if (baselineMonthlyKm > 0) {
    const expectedDaily = monthWeight * (curMonthKm / dayOfMonth) + (1 - monthWeight) * baseDaily
    const predicted = curMonthKm + expectedDaily * remDays
    monthTargetKm = Math.max(Math.round(predicted), Math.ceil(curMonthKm))
  } else if (curMonthKm > 0) {
    const effectiveDays = Math.max(dayOfMonth, 5)
    const predicted = Math.min(curMonthKm + (curMonthKm / effectiveDays) * remDays, curMonthKm * 4)
    monthTargetKm = Math.max(Math.round(predicted), Math.ceil(curMonthKm))
  } else {
    monthTargetKm = 30
    monthIsStarter = true
  }

  const monthProgressPct = monthIsStarter
    ? 0
    : (remDays === 0 && curMonthKm > 0 ? 100 : clampProgress(curMonthKm, monthTargetKm))

  let monthSummaryText
  let monthHeroCurrent
  let monthHeroHint
  if (monthIsStarter) {
    monthSummaryText = '本月暂未打卡 · 先定 30 km 小目标，迈出第一步'
    monthHeroCurrent = '本月暂未打卡'
    monthHeroHint = '先定 30 km 小目标'
  } else if (remDays === 0) {
    monthSummaryText = '本月已跑 ' + formatGroupedKm(curMonthKm, 1) + ' km · 本月收官达成 100%'
    monthHeroCurrent = '已跑 ' + formatGroupedKm(curMonthKm, 1) + ' km'
    monthHeroHint = '本月收官达成 100%'
  } else {
    monthSummaryText = '已跑 ' + formatGroupedKm(curMonthKm, 1) + ' km · 按近期节奏月底预计 ' + formatGroupedKm(monthTargetKm, 0) + ' km'
    monthHeroCurrent = '已跑 ' + formatGroupedKm(curMonthKm, 1) + ' km'
    monthHeroHint = '按近期节奏月底预计'
  }

  const monthSlot = {
    key: 'month',
    theme: 'month',
    badgeLabel: '本月预测',
    idleLabel: monthIsStarter ? '本月起步' : '本月预计',
    activeLabel: monthIsStarter ? '起步冲刺' : '月标冲刺',
    isPending: false,
    isStarter: monthIsStarter,
    targetKm: monthTargetKm,
    valueText: formatCompactKm(monthTargetKm),
    heroValueText: formatGroupedKm(monthTargetKm, 0),
    unitText: 'km',
    fullTargetText: formatGroupedKm(monthTargetKm, 0) + ' km',
    progressPct: monthProgressPct,
    pctText: monthProgressPct + '%',
    heroCurrentText: monthHeroCurrent,
    heroHintText: monthHeroHint,
    summaryText: monthSummaryText
  }

  const yearPending = yearKm === null && !yearFallbackDone
  const effectiveYearKm = yearKm !== null ? Math.max(yearKm, curMonthKm) : curMonthKm
  let activeDaily = 0
  if (effectiveYearKm > 0) {
    const ytdDaily = effectiveYearKm / Math.max(dayOfYear, 14)
    if (curMonthKm > 0 && dayOfMonth >= 3 && dayOfYear >= 15) {
      activeDaily = 0.75 * (effectiveYearKm / dayOfYear) + 0.25 * (curMonthKm / dayOfMonth)
    } else {
      activeDaily = ytdDaily
    }
  } else if (curMonthKm > 0) {
    activeDaily = curMonthKm / Math.max(dayOfMonth, 5)
  }

  let yearSlot
  if (yearPending) {
    yearSlot = {
      key: 'year',
      theme: 'year',
      badgeLabel: '本年预测',
      idleLabel: '本年预计',
      activeLabel: '冲刺年标',
      isPending: true,
      isStarter: false,
      targetKm: 0,
      valueText: '—',
      heroValueText: '—',
      unitText: '',
      fullTargetText: '—',
      progressPct: 0,
      pctText: '—',
      heroCurrentText: '正在同步今年跑量',
      heroHintText: '即将生成年度目标',
      summaryText: '正在同步今年跑量并测算年度目标…'
    }
  } else if (effectiveYearKm > 0) {
    const predictedYear = effectiveYearKm + activeDaily * remYearDays
    const yearTargetKm = Math.max(Math.round(predictedYear), Math.ceil(effectiveYearKm))
    const yearProgressPct = remYearDays === 0 ? 100 : clampProgress(effectiveYearKm, yearTargetKm)
    const yearSummaryText = remYearDays === 0
      ? ('今年已跑 ' + formatGroupedKm(effectiveYearKm, 0) + ' km · 年度收官达成 100%')
      : ('今年已跑 ' + formatGroupedKm(effectiveYearKm, 0) + ' km · 照此节奏年底预计 ' + formatGroupedKm(yearTargetKm, 0) + ' km')
    yearSlot = {
      key: 'year',
      theme: 'year',
      badgeLabel: '本年预测',
      idleLabel: '本年预计',
      activeLabel: '冲刺年标',
      isPending: false,
      isStarter: false,
      targetKm: yearTargetKm,
      valueText: formatCompactKm(yearTargetKm),
      heroValueText: formatGroupedKm(yearTargetKm, 0),
      unitText: 'km',
      fullTargetText: formatGroupedKm(yearTargetKm, 0) + ' km',
      progressPct: yearProgressPct,
      pctText: yearProgressPct + '%',
      heroCurrentText: '今年已跑 ' + formatGroupedKm(effectiveYearKm, 0) + ' km',
      heroHintText: remYearDays === 0 ? '年度收官达成 100%' : '按今年节奏年底预计',
      summaryText: yearSummaryText
    }
  } else {
    const starterYear = totalKm !== null && totalKm >= 500 ? 500 : 300
    yearSlot = {
      key: 'year',
      theme: 'year',
      badgeLabel: '本年预测',
      idleLabel: '年度起步',
      activeLabel: '年度启程',
      isPending: false,
      isStarter: true,
      targetKm: starterYear,
      valueText: formatCompactKm(starterYear),
      heroValueText: formatGroupedKm(starterYear, 0),
      unitText: 'km',
      fullTargetText: formatGroupedKm(starterYear, 0) + ' km',
      progressPct: 0,
      pctText: '0%',
      heroCurrentText: '今年暂未起跑',
      heroHintText: '先冲 ' + starterYear + ' km 起步线',
      summaryText: '今年暂未起跑 · 先冲 ' + starterYear + ' km 年度起步线'
    }
  }

  const curTotalKm = totalKm !== null ? totalKm : Math.max(yearKm !== null ? yearKm : 0, curMonthKm)
  let totalSlot
  if (curTotalKm > 0) {
    const targetMilestone = nextTotalMilestone(curTotalKm)
    const remaining = Math.max(1, Math.ceil(targetMilestone - curTotalKm))
    const totalProgressPct = Math.min(99, Math.max(1, clampProgress(curTotalKm, targetMilestone)))
    let etaText = ''
    let etaShortText = ''
    if (remaining > 0 && activeDaily >= 0.2) {
      const estDays = Math.ceil(remaining / activeDaily)
      if (estDays <= 45) {
        etaText = '（预计约 ' + estDays + ' 天）'
        etaShortText = '约 ' + estDays + ' 天'
      } else if (estDays <= 365) {
        const estMonths = Math.max(2, Math.round(estDays / 30))
        etaText = '（约 ' + estMonths + ' 个月）'
        etaShortText = '约 ' + estMonths + ' 个月'
      }
    }
    totalSlot = {
      key: 'total',
      theme: 'total',
      badgeLabel: '总里程碑',
      idleLabel: '下个里程',
      activeLabel: '奔向里程',
      isPending: false,
      isStarter: false,
      targetKm: targetMilestone,
      valueText: formatCompactKm(targetMilestone),
      heroValueText: formatGroupedKm(targetMilestone, 0),
      unitText: 'km',
      fullTargetText: formatGroupedKm(targetMilestone, 0) + ' km',
      progressPct: totalProgressPct,
      pctText: totalProgressPct + '%',
      heroCurrentText: '累计 ' + formatGroupedKm(curTotalKm, 0) + ' km',
      heroHintText: '还差 ' + formatGroupedKm(remaining, 0) + ' km' + (etaShortText ? ' · ' + etaShortText : ''),
      summaryText: '累计 ' + formatGroupedKm(curTotalKm, 0) + ' km · 距 ' + formatGroupedKm(targetMilestone, 0) + ' km 里程碑还差 ' + formatGroupedKm(remaining, 0) + ' km' + etaText
    }
  } else {
    totalSlot = {
      key: 'total',
      theme: 'total',
      badgeLabel: '总里程碑',
      idleLabel: '首个里程',
      activeLabel: '首百冲刺',
      isPending: false,
      isStarter: true,
      targetKm: 100,
      valueText: '100',
      heroValueText: '100',
      unitText: 'km',
      fullTargetText: '100 km',
      progressPct: 0,
      pctText: '0%',
      heroCurrentText: '累计跑量起步中',
      heroHintText: '向首个 100 km 出发',
      summaryText: '累计跑量起步中 · 向首个 100 km 里程碑出发'
    }
  }

  return [monthSlot, yearSlot, totalSlot]
}

const GOAL_CURVE_PRESETS = {
  0: [
    { x: 148, y: 184 },
    { x: 338, y: 184 },
    { x: 524, y: 128 },
    { x: 536, y: 4 }
  ],
  1: [
    { x: 376, y: 184 },
    { x: 596, y: 184 },
    { x: 656, y: 122 },
    { x: 536, y: 4 }
  ],
  2: [
    { x: 602, y: 184 },
    { x: 652, y: 162 },
    { x: 598, y: 88 },
    { x: 536, y: 4 }
  ]
}

function cubicBezierPoint(p0, p1, p2, p3, t) {
  const u = 1 - t
  const uu = u * u
  const tt = t * t
  const uuu = uu * u
  const ttt = tt * t
  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y
  }
}

function round1(val) {
  return Math.round(val * 10) / 10
}

function buildGoalCurveDots(activeIndex, _runnerDir = 'right', dotCount = 16) {
  const tab = [0, 1, 2].includes(Number(activeIndex)) ? Number(activeIndex) : 0
  const count = Math.max(2, Math.floor(Number(dotCount) || 16))
  const [p0, p1, p2, p3] = GOAL_CURVE_PRESETS[tab]

  const sampleSteps = 60
  const samples = []
  let totalLen = 0
  for (let i = 0; i <= sampleSteps; i++) {
    const pt = cubicBezierPoint(p0, p1, p2, p3, i / sampleSteps)
    if (i > 0) {
      const prev = samples[i - 1]
      totalLen += Math.hypot(pt.x - prev.x, pt.y - prev.y)
    }
    samples.push({ x: pt.x, y: pt.y, len: totalLen })
  }

  const dots = []
  let cursor = 0
  for (let i = 0; i < count; i++) {
    const targetLen = i === count - 1 ? totalLen : (i / (count - 1)) * totalLen
    while (cursor < sampleSteps - 1 && samples[cursor + 1].len < targetLen) {
      cursor++
    }
    const a = samples[cursor]
    const b = samples[Math.min(sampleSteps, cursor + 1)]
    const seg = b.len - a.len
    const ratio = seg > 0 ? Math.min(1, Math.max(0, (targetLen - a.len) / seg)) : 0
    dots.push({
      idx: i,
      x: round1(a.x + (b.x - a.x) * ratio),
      y: round1(a.y + (b.y - a.y) * ratio),
      delay: i * 56
    })
  }
  return dots
}

module.exports = {
  parseNonNegativeNumber,
  nextTotalMilestone,
  formatCompactKm,
  formatGroupedKm,
  buildRankingGoalForecasts,
  buildGoalCurveDots
}

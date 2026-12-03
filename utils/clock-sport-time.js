function pad2(num) {
  const n = Number(num)
  return n < 10 ? '0' + String(n) : String(n)
}

function isValidCalendarDate(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false
  }
  if (year < 1970 || year > 2099 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false
  }
  const d = new Date(year, month - 1, day)
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day
}

function isValidClockTime(hour, minute) {
  return (
    Number.isInteger(hour) &&
    Number.isInteger(minute) &&
    hour >= 0 &&
    hour <= 23 &&
    minute >= 0 &&
    minute <= 59
  )
}

function normalizeHourWithPeriod(hour, period) {
  if (!period) return hour
  if (/^(下午|晚上|傍晚|pm)$/i.test(period)) {
    return hour >= 1 && hour <= 11 ? hour + 12 : hour
  }
  if (period === '中午') {
    return hour === 1 ? 13 : hour
  }
  if (/^(凌晨|am)$/i.test(period)) {
    return hour === 12 ? 0 : hour
  }
  return hour
}

function extractTimeFromText(text, fallbackTimePart) {
  if (!text) return fallbackTimePart
  const match = String(text).match(
    /(?:(凌晨|早上|上午|中午|下午|晚上|傍晚|AM|PM|am|pm)\s*)?(\d{1,2})\s*[:：时]\s*(\d{1,2})(?:\s*[:：分]\s*\d{1,2})?/
  )
  if (!match) return fallbackTimePart
  const hh = normalizeHourWithPeriod(Number(match[2]), match[1])
  const mm = Number(match[3])
  if (!isValidClockTime(hh, mm)) return fallbackTimePart
  return pad2(hh) + ':' + pad2(mm)
}

function formatCurrentSportTime(now) {
  const d = now instanceof Date && !isNaN(now.getTime()) ? now : new Date()
  const sportDate = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
  const sportTimePart = pad2(d.getHours()) + ':' + pad2(d.getMinutes())
  return {
    sportDate: sportDate,
    sportTimePart: sportTimePart,
    date: sportDate + ' ' + sportTimePart,
    recognized: false
  }
}

/**
 * 解析截图识别出的运动时间；未能识别有效日期/时间时回落到当前日期与时间
 */
function resolveSportTimeState(rawValue, now) {
  const fallback = formatCurrentSportTime(now)
  if (rawValue === undefined || rawValue === null) {
    return fallback
  }
  const raw = String(rawValue).trim()
  if (!raw || raw === 'null' || raw === 'undefined') {
    return fallback
  }

  // 1) 完整年月日 + 可选时分（支持前缀文案、星期、AM/PM 及多种分隔符）
  const fullMatch = raw.match(
    /(\d{4})\s*[-/年.]\s*(\d{1,2})\s*[-/月.]\s*(\d{1,2})(?:\s*日)?/
  )
  if (fullMatch) {
    const year = Number(fullMatch[1])
    const month = Number(fullMatch[2])
    const day = Number(fullMatch[3])
    if (isValidCalendarDate(year, month, day)) {
      const sportDate = year + '-' + pad2(month) + '-' + pad2(day)
      const tail = raw.slice(fullMatch.index + fullMatch[0].length)
      const sportTimePart = extractTimeFromText(tail, fallback.sportTimePart)
      return {
        sportDate: sportDate,
        sportTimePart: sportTimePart,
        date: sportDate + ' ' + sportTimePart,
        recognized: true
      }
    }
    return fallback
  }

  // 2) 缺少年份的月日 + 可选时分（如 09-30 07:30、11月16日 下午 5:30）
  const mdMatch = raw.match(
    /(?:^|[^\d.])(\d{1,2})\s*[-/月.]\s*(\d{1,2})(?:\s*日)?(?=$|[^\d.])/
  )
  if (mdMatch) {
    const baseDate = now instanceof Date && !isNaN(now.getTime()) ? now : new Date()
    const year = baseDate.getFullYear()
    const month = Number(mdMatch[1])
    const day = Number(mdMatch[2])
    if (isValidCalendarDate(year, month, day)) {
      const sportDate = year + '-' + pad2(month) + '-' + pad2(day)
      const tail = raw.slice(mdMatch.index + mdMatch[0].length)
      const sportTimePart = extractTimeFromText(tail, fallback.sportTimePart)
      return {
        sportDate: sportDate,
        sportTimePart: sportTimePart,
        date: sportDate + ' ' + sportTimePart,
        recognized: true
      }
    }
  }

  // 3) 仅时间（如 07:30、下午 5:30），日期补当天
  const timeOnlyMatch = raw.match(
    /^(?:(凌晨|早上|上午|中午|下午|晚上|傍晚|AM|PM|am|pm)\s*)?(\d{1,2})\s*[:：]\s*(\d{1,2})(?:\s*[:：]\s*\d{1,2})?$/
  )
  if (timeOnlyMatch) {
    const hh = normalizeHourWithPeriod(Number(timeOnlyMatch[2]), timeOnlyMatch[1])
    const mm = Number(timeOnlyMatch[3])
    if (isValidClockTime(hh, mm)) {
      const sportTimePart = pad2(hh) + ':' + pad2(mm)
      return {
        sportDate: fallback.sportDate,
        sportTimePart: sportTimePart,
        date: fallback.sportDate + ' ' + sportTimePart,
        recognized: true
      }
    }
  }

  return fallback
}

function mergePickedSportDate(nextDate, currentTimePart, now) {
  const fallback = formatCurrentSportTime(now)
  const datePart = typeof nextDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(nextDate.trim())
    ? nextDate.trim()
    : fallback.sportDate
  const timePart = typeof currentTimePart === 'string' && /^\d{2}:\d{2}$/.test(currentTimePart.trim())
    ? currentTimePart.trim()
    : fallback.sportTimePart
  return {
    sportDate: datePart,
    sportTimePart: timePart,
    date: datePart + ' ' + timePart
  }
}

function mergePickedSportTime(currentDate, nextTime, now) {
  const fallback = formatCurrentSportTime(now)
  const datePart = typeof currentDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(currentDate.trim())
    ? currentDate.trim()
    : fallback.sportDate
  const timePart = typeof nextTime === 'string' && /^\d{2}:\d{2}$/.test(nextTime.trim())
    ? nextTime.trim()
    : fallback.sportTimePart
  return {
    sportDate: datePart,
    sportTimePart: timePart,
    date: datePart + ' ' + timePart
  }
}

module.exports = {
  formatCurrentSportTime,
  resolveSportTimeState,
  mergePickedSportDate,
  mergePickedSportTime
}

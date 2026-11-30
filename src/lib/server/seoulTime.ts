type SeoulParts = {
  year: string
  month: string
  day: string
  hour: string
  minute: string
}

function seoulParts(date = new Date()): SeoulParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '00'

  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
  }
}

/** YYYY-MM (Asia/Seoul) */
export function seoulMonthKey(date = new Date()): string {
  const p = seoulParts(date)
  return `${p.year}-${p.month}`
}

/** YYYY-MM-DD (Asia/Seoul) */
export function seoulDayKey(date = new Date()): string {
  const p = seoulParts(date)
  return `${p.year}-${p.month}-${p.day}`
}

/** YYYY-MM-DD-HH-mm (Asia/Seoul) — rate-limit bucket */
export function seoulMinuteKey(date = new Date()): string {
  const p = seoulParts(date)
  return `${p.year}-${p.month}-${p.day}-${p.hour}-${p.minute}`
}

/** ISO time when the current UTC minute ends (rate-limit reset hint) */
export function nextMinuteResetIso(date = new Date()): string {
  return new Date(Math.ceil((date.getTime() + 1) / 60_000) * 60_000).toISOString()
}

/** Rough next Seoul calendar day 00:00 as ISO */
export function nextSeoulDayResetIso(date = new Date()): string {
  const p = seoulParts(date)
  // Build "tomorrow 00:00 Asia/Seoul" via noon UTC tomorrow approximation then re-key
  const approx = new Date(`${p.year}-${p.month}-${p.day}T15:00:00Z`) // Seoul midnight ≈ previous day 15:00 UTC
  const next = new Date(approx.getTime() + 24 * 60 * 60 * 1000)
  return next.toISOString()
}

/** Rough next Seoul month start as ISO */
export function nextSeoulMonthResetIso(date = new Date()): string {
  const p = seoulParts(date)
  const y = Number(p.year)
  const m = Number(p.month)
  const nextY = m === 12 ? y + 1 : y
  const nextM = m === 12 ? 1 : m + 1
  const mm = String(nextM).padStart(2, '0')
  // Seoul 00:00 ≈ UTC previous day 15:00
  return new Date(`${nextY}-${mm}-01T15:00:00Z`).toISOString()
}

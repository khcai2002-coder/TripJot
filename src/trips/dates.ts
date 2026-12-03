const dayMs = 86_400_000
export const visibleDayLimit = 14
export const maxTripDays = 60

export function dateDifference(start: string, end: string) {
  return (Date.parse(end) - Date.parse(start)) / dayMs
}

export function isIsoDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && value.slice(0, 4) !== '0000'
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value
}

export function inclusiveDays(start: string, end: string) {
  return dateDifference(start, end) + 1
}

export function shiftDate(date: string, days: number) {
  return new Date(Date.parse(date) + days * dayMs).toISOString().slice(0, 10)
}

export function localDate(date = new Date()) {
  return [String(date.getFullYear()).padStart(4, '0'), String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')].join('-')
}

export function countdown(start: string, end: string, confirmed: string, today: string) {
  if (today > end) return { phase: 'after', days: 0, percent: 100 } as const
  if (today === end) return { phase: 'return-today', days: 0, percent: 100 } as const
  if (today >= start) {
    const elapsed = dateDifference(start, today)
    return {
      phase: 'during',
      days: dateDifference(today, end),
      percent: Math.round(elapsed / inclusiveDays(start, end) * 100),
    } as const
  }
  const wait = dateDifference(confirmed, start)
  const elapsed = dateDifference(confirmed, today)
  const percent = wait > 0 ? Math.max(0, Math.min(100, Math.round(elapsed / wait * 100))) : 0
  return { phase: 'before', days: dateDifference(today, start), percent } as const
}

export function dayTabs(start: string, end: string) {
  return Array.from({ length: inclusiveDays(start, end) }, (_, index) => ({
    day: index + 1, date: shiftDate(start, index),
  }))
}

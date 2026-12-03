import { inclusiveDays, isIsoDate, maxTripDays } from './dates'
import { isCountry } from './countries'

export type TripHistoryEntry = {
  id: string
  title: string
  country: string
  start: string
  end: string
  to: string
}

export const demoPastTrip = {
  id: 'demo-past-portugal', country: 'PT', start: '2025-10-04', end: '2025-10-10',
  confirmed: '2025-09-10T12:00:00', to: '/demo/past/portugal',
} as const

export function completedTrips(entries: readonly TripHistoryEntry[], today: string) {
  return entries.filter(({ start, end, country }) =>
    isIsoDate(start) && isIsoDate(end) && isCountry(country)
    && start <= end && inclusiveDays(start, end) <= maxTripDays && end < today)
    .sort((a, b) => b.end.localeCompare(a.end) || b.start.localeCompare(a.start) || a.id.localeCompare(b.id))
}

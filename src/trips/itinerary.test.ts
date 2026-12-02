import { expect, test } from 'vitest'
import migration from '../../supabase/migrations/0002_trip_confirm.sql?raw'
import { countries, countryImage } from './countries'
import { countdown, dayTabs, inclusiveDays, visibleDayLimit } from './dates'

test('counts calendar days inclusively across months and on a same-day trip', () => {
  expect(inclusiveDays('2028-02-28', '2028-03-01')).toBe(3)
  expect(inclusiveDays('2028-03-01', '2028-03-01')).toBe(1)
})

test('counts down to departure and then to return using local calendar dates', () => {
  const state = (today: string, end = '2028-03-05') => countdown('2028-03-03', end, '2028-03-01', today)
  expect(state('2028-02-28')).toEqual({ phase: 'before', days: 4, percent: 0 })
  expect(state('2028-03-02')).toEqual({ phase: 'before', days: 1, percent: 50 })
  expect(state('2028-03-03')).toEqual({ phase: 'during', days: 2, percent: 0 })
  expect(state('2028-03-04')).toEqual({ phase: 'during', days: 1, percent: 33 })
  expect(state('2028-03-05')).toEqual({ phase: 'return-today', days: 0, percent: 100 })
  expect(state('2028-03-06')).toEqual({ phase: 'after', days: 0, percent: 100 })
  expect(state('2028-03-03', '2028-03-03')).toEqual({ phase: 'return-today', days: 0, percent: 100 })
  expect(countdown('2026-12-28', '2027-01-03', '2026-12-01', '2026-12-31'))
    .toEqual({ phase: 'during', days: 3, percent: 43 })
})

test('generates every date while limiting each displayed window to 14 tabs', () => {
  expect(visibleDayLimit).toBe(14)
  expect(dayTabs('2028-03-01', '2028-03-16')).toMatchObject([
    { date: '2028-03-01', day: 1 }, ...Array.from({ length: 14 }, (_, i) => ({ day: i + 2 })),
    { date: '2028-03-16', day: 16 },
  ])
})

test('uses a matching postcard file regardless of country-code case', () => {
  const files = { '../assets/countries/pt.webp': '/assets/portugal.webp' }
  expect(countryImage('PT', files)).toBe('/assets/portugal.webp')
  expect(countryImage('pT', files)).toBe('/assets/portugal.webp')
  expect(countryImage('HK', files)).toBeUndefined()
})


test('loads shipped postcards and falls back for all other country codes', () => {
  const illustrated = new Set('AU CH CN DE EG ES FR GB GR HK ID IN IT JP KR MY PT SG TH TR TW US VN'.split(' '))
  for (const { code } of countries('en')) {
    if (illustrated.has(code)) {
      expect(countryImage(code), code).toMatch(new RegExp('/' + code.toLowerCase() + '\\.webp$'))
    } else {
      expect(countryImage(code), code).toBeUndefined()
    }
  }
})

test('accepts the same ISO 3166-1 alpha-2 codes in the picker and the database', () => {
  const constraint = migration.match(/add constraint proposals_country check \(country_code in \(([\s\S]*?)\)\)/)
  const databaseCodes = Array.from(constraint?.[1].matchAll(/'([A-Z]{2})'/g) ?? [], match => match[1])
  expect(databaseCodes).toHaveLength(249)
  expect(databaseCodes.sort()).toEqual(countries('en').map(({ code }) => code).sort())
})

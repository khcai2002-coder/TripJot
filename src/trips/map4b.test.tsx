// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, test } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { LanguageProvider } from '../i18n/Language'
import { RouteMap } from './RouteMap'
import { mapPlaces, type RoutePlace } from './map4b'
import type { Phase4Item } from './phase4'

afterEach(cleanup)
const item = (id: string, day_date: string, sort_order: number, title = id): Phase4Item => ({
  id, day_date, sort_order, title, place_label: title, lat: 38.7, lng: -9.1, type: 'place',
  body: null, time: null, cost_estimate: null, currency: null, meta: {},
})

test('All takes first ordered mapped place per trip day and Day includes all its own places', () => {
  const days = [{ date: '2026-12-15', day: 1 }, { date: '2026-12-16', day: 2 }]
  const input = [item('second', days[0].date, 2), item('porto', days[1].date, 3), item('first', days[0].date, 1, '  Lisbon  '),
    { ...item('bad', days[0].date, 5), lng: 999 }, item('outside', '2026-12-17', 1)]
  expect(mapPlaces(input, days, '').map(row => row.id)).toEqual(['first', 'porto'])
  expect(mapPlaces(input, days, days[0].date).map(row => row.id)).toEqual(['first', 'second'])
  expect(mapPlaces(input, days, '')[0]?.label).toBe('  Lisbon  ')
  const missingFirst = { ...item('older', days[0].date, 0), lng: undefined }
  expect(mapPlaces([...input, missingFirst], days, '').map(row => row.id)).toEqual(['porto'])
  expect(mapPlaces([...input, missingFirst], days, days[0].date).map(row => row.id)).toEqual(['first', 'second'])
})

test('unlocated ordinary proposals do not hide a mapped place; pins show the separate name', () => {
  const days = [{ date: '2026-12-15', day: 1 }]
  const input = [
    { ...item('without-pin', days[0].date, 1), lat: null, lng: null, simple_proposal: true },
    { ...item('meet', days[0].date, 2, 'Meet for lunch'), location_name: '  Lisbon  ', simple_proposal: true },
  ]
  expect(mapPlaces(input, days, '')).toEqual([{ id: 'meet', date: days[0].date, label: '  Lisbon  ', number: 1, coordinates: [-9.1, 38.7] }])
})

test('accessible text place opens selected day card and keyboard button jumps', () => {
  const places: RoutePlace[] = [{ id: 's', date: '2026-12-16', number: 2, label: 'Sintra', coordinates: [-9.39, 38.79] }]
  const picked: string[] = []
  render(<LanguageProvider><RouteMap country="PT" places={places} all onDay={date => picked.push(date)} /></LanguageProvider>)
  const map = screen.getByRole('region', { name: '全程地图' })
  fireEvent.click(within(map).getByRole('button', { name: /第2天.*Sintra/ }))
  fireEvent.click(within(map).getByRole('button', { name: '查看当天行程' }))
  expect(picked).toEqual(['2026-12-16'])
})

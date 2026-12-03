// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import App from '../App'

afterEach(() => {
  cleanup()
  localStorage.clear()
  window.history.replaceState(null, '', '/')
})

function openDemo(language: 'zh' | 'en' = 'en') {
  localStorage.setItem('tripmate-language', language)
  window.history.replaceState(null, '', '/#/demo')
  return render(<App />)
}

test('All shows the seven map day markers and the lists, but no day photos or timeline', () => {
  const { container } = openDemo()
  const map = screen.getByRole('region', { name: 'Full trip map' })
  expect(within(map).getAllByRole('button', { name: /Open day \d/i })).toHaveLength(7)
  expect(container.querySelectorAll('[data-route-leg]').length).toBeGreaterThanOrEqual(6)
  expect(screen.getByRole('heading', { name: 'Trip checklist' })).toBeVisible()
  expect(screen.getByRole('heading', { name: 'Budget overview' })).toBeVisible()
  expect(screen.queryByRole('heading', { name: 'Daily timetable' })).not.toBeInTheDocument()
  expect(screen.queryByRole('img', { name: 'Pena Palace' })).not.toBeInTheDocument()
})

test('a map marker and a day tab update the same selection; All restores both lists', () => {
  openDemo()
  const map = screen.getByRole('region', { name: 'Full trip map' })
  fireEvent.click(within(map).getByRole('button', { name: /^Open day 3/ }))
  expect(screen.getByRole('button', { name: /^Day 3/, pressed: true })).toBeVisible()
  expect(screen.getByRole('region', { name: 'Day route map' })).toBeVisible()
  expect(screen.getByRole('img', { name: 'Pena Palace' })).toBeVisible()
  const agenda = screen.getByRole('list', { name: 'Daily timetable' })
  expect(within(agenda).getByText('Pena Palace')).toBeVisible()
  expect(within(agenda).queryByText('Belém Tower')).not.toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Budget overview' })).not.toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Trip checklist' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /^Day 2/ }))
  expect(screen.getByRole('img', { name: 'Belém Tower' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: /^All$/ }))
  expect(screen.getByRole('heading', { name: 'Budget overview' })).toBeVisible()
  expect(screen.getByRole('heading', { name: 'Trip checklist' })).toBeVisible()
})

test('the sample checklist stays checked after switching days and reopening the demo', () => {
  const view = openDemo('zh')
  const checkbox = screen.getByRole('checkbox', { name: '检查护照' })
  fireEvent.click(checkbox)
  fireEvent.click(screen.getByRole('button', { name: /^第1天/ }))
  fireEvent.click(screen.getByRole('button', { name: /^全部$/ }))
  expect(screen.getByRole('checkbox', { name: '检查护照' })).toBeChecked()
  view.unmount()
  openDemo('zh')
  expect(screen.getByRole('checkbox', { name: '检查护照' })).toBeChecked()
})

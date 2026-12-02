/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, test, vi } from 'vitest'
import { en } from './i18n/en'
import { zh } from './i18n/zh'
import { LanguageProvider } from './i18n/Language'
import { BoardingPass } from './trips/Itinerary'
import App from './App'

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ auth: { getSession: () => Promise.resolve({ data: { session: null }, error: null }) } }),
}))
vi.stubEnv('VITE_SUPABASE_URL', 'https://example.invalid')
vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-placeholder')

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
})

test('without an invite starts directly at the two-field create form', async () => {
  render(<App />)
  expect(screen.getByRole('heading', { name: zh.createGroup, level: 1 })).toBeVisible()
  expect(screen.getAllByRole('textbox')).toHaveLength(2)
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('link', { name: zh.myGroups }))
  expect(await screen.findByRole('heading', { name: zh.myGroups })).toBeVisible()
})

test('direct invite route asks only for a display name', () => {
  window.location.hash = '/join/' + 'e'.repeat(32)
  render(<App />)
  expect(screen.getByRole('heading', { name: zh.joinGroup, level: 1 })).toBeVisible()
  expect(screen.getAllByRole('textbox')).toEqual([screen.getByLabelText(zh.displayName)])
})

test('demo renders the Portuguese sample offline and filters adopted items by day', () => {
  window.location.hash = '/demo'
  const fetch = vi.spyOn(window, 'fetch')
  render(<App />)
  expect(screen.getByText(zh.sampleLabel)).toBeVisible()
  expect(screen.getByRole('img', { name: '葡萄牙' })).toBeVisible()
  expect(screen.queryByText('葡萄牙')).not.toBeInTheDocument()
  expect(screen.getByText('7 天')).toBeVisible()
  expect(screen.getByText(zh.demoSee)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: /^第1天/ }))
  expect(screen.getByText(zh.demoStay)).toBeVisible()
  expect(screen.queryByText(zh.demoSee)).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: zh.all }))
  expect(screen.getByText(zh.demoSee)).toBeVisible()
  expect(fetch).not.toHaveBeenCalled()
})

test('hides empty flight, seat and gate fields and displays a populated field', () => {
  render(<LanguageProvider><BoardingPass country="PT" start="2028-03-01" end="2028-03-03" items={[{
    id: 'transport', type: 'transport', title: 'Flight', body: null, day_date: null,
    cost_estimate: null, currency: null, meta: { flight: 'TP123', seat: ' ', gate: '' },
  }]} /></LanguageProvider>)
  const ticket = screen.getByRole('article', { name: zh.boardingPass })
  expect(within(ticket).getByText(zh.flight)).toBeVisible()
  expect(within(ticket).getByText('TP123')).toBeVisible()
  expect(within(ticket).queryByText(zh.seat)).not.toBeInTheDocument()
  expect(within(ticket).queryByText(zh.gate)).not.toBeInTheDocument()
})

test('defaults to Chinese and remembers a language change on the demo route', () => {
  window.location.hash = '/demo'
  const { unmount } = render(<App />)
  expect(document.documentElement).toHaveAttribute('lang', 'zh-CN')
  fireEvent.click(screen.getByRole('button', { name: zh.languageToggle + ' · ' + zh.englishMode }))
  expect(screen.getByRole('heading', { name: en.demoTitle })).toBeVisible()
  unmount()
  render(<App />)
  expect(screen.getByRole('heading', { name: en.demoTitle })).toBeVisible()
  expect(document.documentElement).toHaveAttribute('lang', 'en')
})

test('every dictionary has the same message keys', () => {
  expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort())
})

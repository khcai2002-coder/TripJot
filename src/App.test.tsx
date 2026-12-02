/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, test, vi } from 'vitest'
import { en } from './i18n/en'
import { zh } from './i18n/zh'
import { LanguageProvider } from './i18n/Language'
import { BoardingPass, Itinerary } from './trips/Itinerary'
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

test('keeps all ticket labels and renders empty definitions for blank values', () => {
  render(<LanguageProvider><BoardingPass country="PT" start="2028-03-01" end="2028-03-03" items={[{
    id: 'transport', type: 'transport', title: 'Flight', body: null, day_date: null,
    cost_estimate: null, currency: null, meta: { flight: 'TP123', seat: ' ', gate: '' },
  }]} /></LanguageProvider>)
  const ticket = screen.getByRole('article', { name: zh.boardingPass })
  expect(within(ticket).getByText(zh.flight)).toBeVisible()
  expect(within(ticket).getByText('TP123')).toBeVisible()
  expect(within(ticket).getByText(zh.seat)).toBeVisible()
  expect(within(ticket).getByText(zh.gate)).toBeVisible()
  expect(within(ticket).getAllByRole('definition').map(node => node.textContent)).toEqual(['3 天', 'TP123', '', ''])
})

test.each([
  ['zh', '2026年12月28日', '2027年1月3日'],
  ['en', 'Dec 28, 2026', 'Jan 3, 2027'],
])('shows both years on a cross-year ticket in %s', (language, departure, arrival) => {
  localStorage.setItem('tripmate-language', language)
  render(<LanguageProvider><BoardingPass country="PT" start="2026-12-28" end="2027-01-03" items={[]} /></LanguageProvider>)
  expect(screen.getByText(departure).closest('time')).toHaveTextContent(language === 'zh' ? '(周一)' : '(Mon)')
  expect(screen.getByText(arrival).closest('time')).toHaveTextContent(language === 'zh' ? '(周日)' : '(Sun)')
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

test('offers All and every demo day with only All selected initially', () => {
  window.location.hash = '/demo'
  render(<App />)
  const days = within(screen.getByRole('group', { name: zh.tripDays }))
  expect(days.getAllByRole('button')).toHaveLength(8)
  expect(days.getAllByRole('button', { pressed: true })).toEqual([days.getByRole('button', { name: zh.all })])
  for (let day = 1; day <= 7; day++) {
    expect(days.getByRole('button', { name: new RegExp('^' + zh.day.replace('{n}', String(day))), pressed: false })).toBeVisible()
  }
})

test.each(['PT', 'NZ'])('renders the decorative footer for %s', country => {
  const { container } = render(<LanguageProvider><Itinerary title="Trip" country={country}
    start="2028-03-01" end="2028-03-03" confirmed="2028-01-01" items={[]} /></LanguageProvider>)
  const footer = container.querySelector('.trip-footer')
  expect(footer).toHaveAttribute('aria-hidden', 'true')
  if (country === 'PT') {
    expect(footer?.querySelector('img')).toHaveAttribute('src', container.querySelector('.postcard img')?.getAttribute('src'))
    expect(footer?.querySelector('img')).toHaveAttribute('alt', '')
  } else {
    expect(footer).toBeEmptyDOMElement()
  }
})

test('shows the computed demo countdown percentage above the suitcase', () => {
  window.location.hash = '/demo'
  render(<App />)
  const track = screen.getByRole('progressbar')
  expect(track).toHaveAttribute('aria-valuenow', '50')
  expect(within(track).getByText('50%')).toHaveClass('percent')
  expect(track.querySelector('.suitcase')).toHaveAttribute('aria-hidden', 'true')
})

test('moves the selected navigation state between sections', () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  window.location.hash = '/demo'
  render(<App />)
  const nav = within(screen.getByRole('navigation'))
  expect(nav.getByRole('button', { current: 'page' })).toHaveTextContent(zh.plan)
  for (const label of [zh.notes, zh.timeline, zh.plan]) {
    const button = nav.getByRole('button', { name: label })
    fireEvent.click(button)
    expect(nav.getAllByRole('button', { current: 'page' })).toEqual([button])
  }
})

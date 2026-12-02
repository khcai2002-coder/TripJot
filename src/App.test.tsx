/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, test, vi } from 'vitest'
import { en } from './i18n/en'
import { zh } from './i18n/zh'

vi.stubEnv('VITE_SUPABASE_URL', 'https://[')
vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-placeholder')
const { default: App } = await import('./App')

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
})

test('opens the proposal home and provides access to the profile placeholder', async () => {
  render(<App />)
  expect(screen.getByRole('heading', { name: '旅行提议', level: 1 })).toBeVisible()
  fireEvent.click(screen.getByRole('link', { name: '我的资料' }))
  expect(await screen.findByRole('heading', { name: '我的资料', level: 1 })).toBeVisible()
  expect(screen.getByText('暂无个人资料')).toBeVisible()
})

test('all six tabs navigate and expose the active route', async () => {
  render(<App />)
  const nav = screen.getByRole('navigation', { name: '旅行导航' })
  for (const label of ['行程', '预算', '清单', '相册', '讨论', '时间线']) {
    const tab = within(nav).getByRole('link', { name: label })
    fireEvent.click(tab)
    expect(await screen.findByRole('heading', { name: label, level: 1 })).toBeVisible()
    expect(screen.getByRole('link', { current: 'page' })).toBe(tab)
    expect(screen.getByText(/^暂无/)).toBeVisible()
  }
})

test('a direct plan hash shows a clearly labeled sample with a time and day', () => {
  window.location.hash = '/plan'
  render(<App />)
  expect(screen.getByRole('link', { name: '行程', current: 'page' })).toBeVisible()
  expect(screen.getByText('周一 23')).toBeVisible()
  const sample = screen.getByRole('article', { name: '示例站点' })
  expect(within(sample).getByText('09:30')).toBeVisible()
  expect(within(sample).getByText('示例')).toBeVisible()
})

test('the budget placeholder shows estimates only', () => {
  window.location.hash = '/budget'
  render(<App />)
  const main = screen.getByRole('main')
  expect(within(main).getByText('预估', { exact: true })).toBeVisible()
  expect(main).not.toHaveTextContent(/实际|实付|已花费/)
})

test('the home button opens the sample itinerary', async () => {
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: '查看行程示例' }))
  expect(await screen.findByRole('article', { name: '示例站点' })).toBeVisible()
})

test('an unknown hash shows a recovery page with a link home', async () => {
  window.location.hash = '/unknown-route'
  render(<App />)
  expect(screen.getByRole('heading', { name: '页面未找到', level: 1 })).toBeVisible()
  fireEvent.click(screen.getByRole('link', { name: '返回旅行提议' }))
  expect(await screen.findByRole('heading', { name: '旅行提议', level: 1 })).toBeVisible()
})

test('defaults to Simplified Chinese with a browser set to English', () => {
  vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-US')
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-US'])
  render(<App />)
  expect(screen.getByRole('heading', { name: '旅行提议', level: 1 })).toBeVisible()
  expect(screen.getByRole('button', { name: '中 / EN · 英文界面', pressed: false })).toBeVisible()
  expect(screen.queryByText('Travel Buddies')).not.toBeInTheDocument()
  expect(document.documentElement).toHaveAttribute('lang', 'zh-CN')
  expect(document.title).toBe('旅伴')
})

test('switches languages on the current route and restores the choice after remount', () => {
  window.location.hash = '/plan'
  const { unmount } = render(<App />)
  fireEvent.click(screen.getByRole('button', { name: '中 / EN · 英文界面' }))

  expect(screen.getByRole('heading', { name: 'Plan', level: 1 })).toBeVisible()
  expect(screen.getByRole('article', { name: 'Sample stop' })).toBeVisible()
  expect(screen.getByText('Travel Buddies')).toBeVisible()
  expect(screen.getByRole('button', { name: '中 / EN · English interface', pressed: true })).toBeVisible()
  expect(document.documentElement).toHaveAttribute('lang', 'en')
  expect(document.title).toBe('旅伴 | Travel Buddies')

  unmount()
  render(<App />)
  expect(screen.getByRole('heading', { name: 'Plan', level: 1 })).toBeVisible()
  expect(document.documentElement).toHaveAttribute('lang', 'en')
  fireEvent.click(screen.getByRole('button', { name: '中 / EN · English interface' }))
  expect(screen.getByRole('heading', { name: '行程', level: 1 })).toBeVisible()
  expect(document.documentElement).toHaveAttribute('lang', 'zh-CN')
})

test('every dictionary has the same message keys', () => {
  expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort())
})

test('explains malformed Supabase settings in both languages on an invite route', () => {
  window.location.hash = '/join/' + 'e'.repeat(32)
  render(<App />)
  expect(screen.getByRole('status')).toHaveTextContent(zh.setupNeeded)
  fireEvent.click(screen.getByRole('button', { name: zh.languageToggle + ' · ' + zh.englishMode }))
  expect(screen.getByRole('status')).toHaveTextContent(en.setupNeeded)
})

/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, test } from 'vitest'
import App from './App'

afterEach(() => {
  cleanup()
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

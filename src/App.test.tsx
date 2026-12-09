/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, test, vi } from 'vitest'
import { en } from './i18n/en'
import { ja } from './i18n/ja'
import { ko } from './i18n/ko'
import { ms } from './i18n/ms'
import { zh } from './i18n/zh'
import { zhTW } from './i18n/zhTW'
import { LanguageProvider } from './i18n/Language'
import { BoardingPass, Itinerary } from './trips/Itinerary'
import App from './App'

vi.mock('./firebase', () => ({
  isFirebaseConfigured: () => true,
  initAuth: (onSuccess?: (user: { uid: string; displayName: string; email: string }, token: string | null) => void) => {
    onSuccess?.({ uid: 'test-uid', displayName: 'Ming', email: 'ming@example.com' }, 'test-token')
    return () => {}
  },
  googleSignIn: vi.fn(),
  guestSignIn: vi.fn(),
  emailSignIn: vi.fn(),
  emailSignUp: vi.fn(),
  connectGoogleDrive: vi.fn(),
  getAccessToken: () => 'test-token',
  clearAccessToken: vi.fn(),
  logout: vi.fn(),
  auth: { currentUser: { uid: 'test-uid', displayName: 'Ming', email: 'ming@example.com' } },
  db: {},
  OperationType: { CREATE: 'create', UPDATE: 'update', DELETE: 'delete', LIST: 'list', GET: 'get', WRITE: 'write' },
  handleFirestoreError: (err: unknown) => { throw err },
}))

vi.mock('./trips/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./trips/api')>()
  return {
    ...actual,
    isConfigured: () => true,
    listGroups: vi.fn().mockResolvedValue([]),
    listPastTrips: vi.fn().mockResolvedValue([]),
  }
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.useRealTimers()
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
  const backLink = screen.getByRole('link', { name: zh.backHome })
  expect(backLink).toHaveAttribute('href', '#/')
  fireEvent.click(backLink)
  expect(await screen.findByRole('heading', { name: zh.createGroup, level: 1 })).toBeVisible()
})

test('English branding uses TripMate for both header subtitle and document title', () => {
  expect(en.appSubtitle).toBe('TripMate')
  expect(en.documentTitle).toBe('旅伴 | TripMate')
})

test('direct invite route asks only for a display name', () => {
  window.location.hash = '/join/' + 'e'.repeat(32)
  render(<App />)
  expect(screen.getByRole('heading', { name: zh.joinGroup, level: 1 })).toBeVisible()
  expect(screen.getAllByRole('textbox')).toEqual([screen.getByLabelText(zh.displayName)])
})

test('demo shows only the requested itinerary panels in All and Day without the old category cards', () => {
  window.location.hash = '/demo'
  const fetch = vi.spyOn(window, 'fetch')
  render(<App />)
  expect(screen.getByText(zh.sampleLabel)).toBeVisible()
  expect(screen.getByRole('img', { name: '葡萄牙' })).toBeVisible()
  expect(screen.getByText('葡萄牙', { selector: 'b' }).closest('.ticket-country')).toHaveAttribute('aria-hidden', 'true')
  expect(screen.getByText('7 天')).toBeVisible()
  const oldNames = [zh.stay, zh.transport, zh.see, zh.eat, zh.book]
  const checkNoCategories = () => {
    for (const name of oldNames) expect(screen.queryByRole('heading', { name })).not.toBeInTheDocument()
  }
  const checklist = () => screen.queryByRole('region', { name: '旅行待办' })
  const budget = () => screen.queryByRole('region', { name: '预算清单' })
  expect(screen.getByRole('region', { name: '全程地图' })).toBeVisible()
  expect(checklist()).toBeVisible()
  expect(budget()).toBeVisible()
  expect(screen.queryByRole('heading', { name: zh.phaseTimelineForDay })).not.toBeInTheDocument()
  checkNoCategories()
  fireEvent.click(within(screen.getByRole('group', { name: zh.tripDays })).getByRole('button', { name: /^第1天/ }))
  const dayTimeline = screen.getByRole('heading', { name: zh.phaseTimelineForDay })
  expect(dayTimeline).toBeVisible()
  const toggle = screen.getByText(zh.dayMapToggle, { selector: 'summary span' })
  const fold = toggle.closest('details')!
  expect(fold).not.toHaveAttribute('open')
  expect(dayTimeline.compareDocumentPosition(fold) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  fireEvent.click(toggle)
  expect(fold).toHaveAttribute('open')
  expect(screen.getByRole('region', { name: '当天地图' })).toBeVisible()
  expect(checklist()).not.toBeInTheDocument()
  expect(budget()).not.toBeInTheDocument()
  checkNoCategories()
  fireEvent.click(screen.getByRole('button', { name: zh.all }))
  expect(checklist()).toBeVisible()
  checkNoCategories()
  expect(fetch).not.toHaveBeenCalled()
})

test('shows filled flight details and hides blank ones on the ticket', () => {
  render(<LanguageProvider><BoardingPass country="PT" start="2028-03-01" end="2028-03-03" items={[{
    id: 'transport', type: 'transport', title: 'Flight', body: null, day_date: null,
    cost_estimate: null, currency: null, meta: { flight: 'TP123', seat: ' ', gate: '' },
  }]} /></LanguageProvider>)
  const ticket = screen.getByRole('article', { name: zh.boardingPass })
  expect(within(ticket).getByText(zh.flight)).toBeVisible()
  expect(within(ticket).getByText('TP123')).toBeVisible()
  expect(within(ticket).queryByText(zh.seat)).not.toBeInTheDocument()
  expect(within(ticket).queryByText(zh.gate)).not.toBeInTheDocument()
  expect(within(ticket).getAllByRole('definition').map(node => node.textContent)).toEqual(['3 天', 'TP123'])
})

test.each([
  ['zh', '周一 · 2026', '周日 · 2027'],
  ['en', 'Mon · 2026', 'Sun · 2027'],
])('shows both years on a cross-year ticket in %s', (language, departure, arrival) => {
  localStorage.setItem('tripmate-language', language)
  const { container } = render(<LanguageProvider><BoardingPass country="PT" start="2026-12-28" end="2027-01-03" items={[]} /></LanguageProvider>)
  expect(container.querySelector('.ticket-start time')).toHaveTextContent('12/28' + departure)
  expect(container.querySelector('.ticket-end time')).toHaveTextContent('1/3' + arrival)
})

test('defaults to Chinese and remembers a language change on the demo route', () => {
  window.location.hash = '/demo'
  const { unmount } = render(<App />)
  expect(document.documentElement).toHaveAttribute('lang', 'zh-CN')
  fireEvent.click(screen.getByRole('button', { name: zh.chooseLanguage + ' · 简体中文' }))
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'English' }))
  expect(screen.getByRole('heading', { name: en.demoTitle })).toBeVisible()
  unmount()
  render(<App />)
  expect(screen.getByRole('heading', { name: en.demoTitle })).toBeVisible()
  expect(document.documentElement).toHaveAttribute('lang', 'en')

  fireEvent.click(screen.getByRole('button', { name: en.chooseLanguage + ' · English' }))
  fireEvent.click(screen.getByRole('menuitemradio', { name: '日本語' }))
  expect(screen.getByRole('heading', { name: ja.demoTitle })).toBeVisible()
  expect(document.documentElement).toHaveAttribute('lang', 'ja')

  fireEvent.click(screen.getByRole('button', { name: ja.chooseLanguage + ' · 日本語' }))
  fireEvent.click(screen.getByRole('menuitemradio', { name: '한국어' }))
  expect(screen.getByRole('heading', { name: ko.demoTitle })).toBeVisible()
  expect(document.documentElement).toHaveAttribute('lang', 'ko')

  fireEvent.click(screen.getByRole('button', { name: ko.chooseLanguage + ' · 한국어' }))
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'Bahasa Melayu' }))
  expect(screen.getByRole('heading', { name: ms.demoTitle })).toBeVisible()
  expect(document.documentElement).toHaveAttribute('lang', 'ms')
})

test('every dictionary has the same message keys', () => {
  const keys = Object.keys(zh).sort()
  for (const dict of [zhTW, en, ja, ko, ms]) {
    expect(Object.keys(dict).sort()).toEqual(keys)
  }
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

test('shows the computed demo countdown percentage above the plane marker', () => {
  vi.setSystemTime(new Date(2026, 11, 3, 12))
  window.location.hash = '/demo'
  render(<App />)
  const track = screen.getByRole('progressbar')
  expect(track).toHaveAttribute('aria-valuenow', '50')
  expect(within(track).getByText('50%')).toHaveClass('percent')
  expect(track.querySelector('.countdown-plane svg')).toHaveAttribute('aria-hidden', 'true')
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


test.each([
  ['zh', 2, '还剩 1 天'], ['en', 2, '1 day left'], ['en', 1, '2 days left'],
])('localizes the days remaining in %s on March %s', (language, day, label) => {
  vi.setSystemTime(new Date(2028, 2, day, 12))
  try {
    localStorage.setItem('tripmate-language', language)
    const { container } = render(<LanguageProvider><Itinerary title="Trip" country="PT"
      start="2028-03-01" end="2028-03-03" confirmed="2028-02-02T12:00:00Z" items={[]} /></LanguageProvider>)
    expect(container.querySelector('.countdown-label')).toHaveTextContent(label)
  } finally {
    vi.useRealTimers()
  }
})


test.each([
  ['', '12' + zh.daysToGo, false],
  ['2026-12-18', '还剩 3 天', true],
  ['2026-12-21', '今天返程', true],
  ['2026-12-25', '旅程已结束', true],
  ['2026-02-30', '12' + zh.daysToGo, false],
  ['2026-12-18T00:00:00Z', '12' + zh.daysToGo, false],
  ['2026-12-8', '12' + zh.daysToGo, false],
])('applies only valid local calendar overrides on the demo: %s', (today, label, returning) => {
  vi.setSystemTime(new Date(2026, 11, 3, 12))
  window.history.replaceState(null, '', (today ? '/?today=' + encodeURIComponent(today) : '/') + '#/demo')
  const { container } = render(<App />)
  expect(container.querySelector('.countdown-label')).toHaveTextContent(label)
  const name = returning ? '返程倒计时' : '出发倒计时'
  expect(screen.getByRole('region', { name })).toBeVisible()
  expect(screen.getByRole('progressbar', { name })).toBeVisible()
  expect(container.querySelector('.countdown-flight .home') !== null).toBe(returning)
  expect(container.querySelector('.ticket-start time')).toHaveAttribute('datetime', '2026-12-15')
  expect(container.querySelector('.ticket-end time')).toHaveAttribute('datetime', '2026-12-21')
})

test('a real trip does not read or use the demo query override', () => {
  vi.setSystemTime(new Date(2026, 11, 3, 12))
  localStorage.setItem('tripmate-language', 'en')
  window.history.replaceState(null, '', '/?today=2026-12-25#/groups/example')
  const search = vi.spyOn(window, 'URLSearchParams')
  const { container } = render(<LanguageProvider><Itinerary title="Real trip" country="PT"
    start="2026-12-15" end="2026-12-21" confirmed="2026-11-21T12:00:00" items={[]} /></LanguageProvider>)
  expect(screen.getByRole('region', { name: 'Departure countdown' })).toBeVisible()
  expect(container.querySelector('.countdown-label')).toHaveTextContent('12' + en.daysToGo)
  expect(search).not.toHaveBeenCalled()
})

test('marks the boarding pass with a line plane icon and a hidden flight path between the dates', () => {
  const { container } = render(<LanguageProvider><BoardingPass country="PT" start="2026-12-15" end="2026-12-21" items={[]} /></LanguageProvider>)
  expect(container.querySelector('.ticket-chip .airplane')).toHaveAttribute('aria-hidden', 'true')
  expect(container.querySelector('.ticket-dates .airplane')).toBeNull()
  expect(container.querySelector('.ticket-direction')).toHaveAttribute('aria-hidden', 'true')
  expect(container.querySelector('.ticket-direction path')).toBeInTheDocument()
})

test('demo manages checklist and budget in Discussion, and keeps personal ticks beside others', async () => {
  window.location.hash = '/demo'
  render(<App />)
  const task = '保存住宿确认单'
  const mine = () => within(screen.getByRole('region', { name: '旅行待办' }))
    .getByRole('button', { name: new RegExp('^(勾选|取消勾选): ' + task + '$') })
  expect(within(screen.getByRole('region', { name: '旅行待办' })).getByRole('button', { name: '添加待办' })).toBeVisible()
  expect(screen.queryByRole('button', { name: '添加预算' })).not.toBeInTheDocument()
  expect(mine()).toHaveAttribute('aria-pressed', 'false')
  expect(screen.getByLabelText('已勾选：佳怡')).toBeVisible()
  fireEvent.click(mine())
  await screen.findByRole('button', { name: '取消勾选: ' + task })
  expect(mine()).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(mine())
  await screen.findByRole('button', { name: '勾选: ' + task })
  expect(mine()).toHaveAttribute('aria-pressed', 'false')
  expect(screen.getByLabelText('已勾选：佳怡')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '讨论' }))
  fireEvent.click(screen.getByRole('tab', { name: '预算' }))
  expect(screen.queryByRole('button', { name: '添加预算' })).not.toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: /^修改:/ }).length).toBeGreaterThan(0)
  fireEvent.click(screen.getByRole('tab', { name: '待办' }))
  expect(screen.getByRole('button', { name: '添加待办' })).toBeVisible()
  expect(screen.queryByRole('button', { name: '勾选: ' + task })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '添加待办' }))
  fireEvent.change(screen.getByRole('textbox', { name: '待办事项' }), { target: { value: '带相机' } })
  fireEvent.click(screen.getByRole('button', { name: '保存' }))
  expect(await screen.findByText('带相机')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: '行程' }))
  expect(screen.getByRole('button', { name: '勾选: 带相机' })).toBeVisible()
})

test('the reminder bell counts due in-site reminders and leads to the trip checklist', () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  Element.prototype.scrollIntoView = vi.fn()
  window.location.hash = '/demo'
  render(<App />)
  const bell = screen.getByRole('button', { name: '站内提醒 · 1 条提醒已到时间' })
  fireEvent.click(screen.getByRole('button', { name: '讨论' }))
  fireEvent.click(bell)
  expect(screen.getByRole('region', { name: '旅行待办' })).toBeVisible()
  expect(screen.getByText('待办提醒已到时间')).toBeVisible()
})

test('the all-days view lists each day and opens it', () => {
  Element.prototype.scrollIntoView = vi.fn()
  window.location.hash = '/demo'
  render(<App />)
  const daily = within(screen.getByRole('region', { name: zh.dailyPlan }))
  expect(daily.getAllByRole('button')).toHaveLength(7)
  fireEvent.click(daily.getByRole('button', { name: /^第2天/ }))
  expect(within(screen.getByRole('group', { name: zh.tripDays })).getByRole('button', { name: /^第2天/ })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('heading', { name: zh.phaseTimelineForDay })).toBeVisible()
})

test('a to-do can be added straight from the trip page', async () => {
  window.location.hash = '/demo'
  render(<App />)
  const list = within(screen.getByRole('region', { name: '旅行待办' }))
  fireEvent.click(list.getByRole('button', { name: '添加待办' }))
  fireEvent.change(list.getByRole('textbox', { name: '待办事项' }), { target: { value: '换欧元现金' } })
  fireEvent.click(list.getByRole('button', { name: '保存' }))
  expect(await list.findByRole('button', { name: '勾选: 换欧元现金' })).toBeVisible()
})

test('the bottom timeline lists a completed demo trip and opens its original itinerary', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.setSystemTime(new Date(2026, 11, 3, 12))
  window.location.hash = '/demo'
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: zh.timeline }))
  expect(screen.getByRole('heading', { name: '历史旅行' })).toBeVisible()
  expect(screen.queryByRole('article', { name: zh.boardingPass })).not.toBeInTheDocument()
  const past = screen.getByRole('link', { name: /葡萄牙秋日之旅/ })
  expect(past).toHaveAttribute('href', '#/demo/past/portugal')
  expect(screen.queryByRole('link', { name: new RegExp(zh.demoTitle) })).not.toBeInTheDocument()
  fireEvent.click(past)
  expect(await screen.findByRole('heading', { name: '葡萄牙秋日之旅', level: 1 })).toBeVisible()
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: zh.notes })).not.toBeInTheDocument()
  expect(screen.getByRole('region', { name: '预算清单' })).toBeVisible()
  const tick = screen.getByRole('button', { name: '勾选: 检查护照' })
  fireEvent.click(tick)
  expect(screen.getByRole('button', { name: '取消勾选: 检查护照' })).toBeVisible()
  const ticket = screen.getByRole('article', { name: zh.boardingPass })
  expect(ticket.querySelector('time')).toHaveAttribute('datetime', '2025-10-04')
  expect(screen.getByText('旅程已结束')).toBeVisible()
  fireEvent.click(within(screen.getByRole('group', { name: zh.tripDays })).getByRole('button', { name: /^第1天/ }))
  expect(screen.getByRole('heading', { name: zh.phaseTimelineForDay })).toBeVisible()
  expect(screen.getByRole('button', { name: '打开当天相册 1' })).toBeVisible()
  const back = screen.getByRole('link', { name: '返回历史旅行' })
  expect(back).toHaveAttribute('href', '#/demo?tab=history')
  fireEvent.click(back)
  expect(await screen.findByRole('heading', { name: '历史旅行' })).toBeVisible()
  expect(screen.getByRole('navigation').querySelector('[aria-current="page"]')).toHaveTextContent(zh.timeline)
  fireEvent.click(screen.getByRole('button', { name: zh.plan }))
  expect(screen.getByRole('heading', { name: zh.demoTitle, level: 1 })).toBeVisible()
  expect(screen.getByRole('button', { name: zh.all, pressed: true })).toBeVisible()
})

test('opening a bookmarked historical itinerary also has a working in-site return', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  window.location.hash = '/demo/past/portugal'
  render(<App />)
  fireEvent.click(screen.getByRole('link', { name: '返回历史旅行' }))
  expect(await screen.findByRole('heading', { name: '历史旅行' })).toBeVisible()
})

test('pasted share links remain tappable in both direct and voted arrangements', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.setSystemTime(new Date(2026, 11, 3, 12))
  window.location.hash = '/demo'
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: zh.notes }))
  fireEvent.click(screen.getByRole('button', { name: '新增安排' }))
  const form = within(screen.getByRole('form', { name: '新增安排' }))
  const share = '小红书分享： https://xhslink.com/a/abc，收藏后见！\n另看（https://www.instagram.com/p/demo/?a=1&b=2）。'
  fireEvent.change(form.getByLabelText('标题'), { target: { value: '分享口袋清单' } })
  fireEvent.click(form.getByRole('radio', { name: '第1天' }))
  fireEvent.change(form.getByLabelText('说明'), { target: { value: share } })
  fireEvent.click(form.getByRole('button', { name: '直接加入' }))
  await screen.findByRole('status', { name: '' }).catch(() => undefined)
  expect(await screen.findByText('已加入时间线，无需投票。')).toBeVisible()
  fireEvent.click(screen.getByRole('tab', { name: /^投票中/ }))
  const vote = screen.getByRole('article', { name: '乘坐杜罗河游船' })
  const example = 'https://www.visitportugal.com/en'
  expect(within(vote).getByRole('link', { name: example })).toHaveAttribute('href', example)
  fireEvent.click(within(vote).getByRole('button', { name: '采纳 (2)' }))
  fireEvent.click(screen.getByRole('button', { name: zh.plan }))
  const day = within(screen.getByRole('group', { name: zh.tripDays }))
  fireEvent.click(day.getByRole('button', { name: /^第1天/ }))
  const xhs = await screen.findByRole('link', { name: 'https://xhslink.com/a/abc' })
  expect(xhs).toHaveAttribute('href', 'https://xhslink.com/a/abc')
  expect(xhs).toHaveAttribute('rel', 'noopener noreferrer')
  expect(xhs).toHaveAttribute('target', '_blank')
  expect(xhs.closest('p')?.textContent).toBe(share)
  expect(screen.getByRole('link', { name: 'https://www.instagram.com/p/demo/?a=1&b=2' })).toBeVisible()
  fireEvent.click(day.getByRole('button', { name: /^第7天/ }))
  expect(screen.getByRole('link', { name: example })).toHaveAttribute('href', example)
})

test('the preview group title can be renamed without changing boarding-pass dates', async () => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value(this: HTMLDialogElement) { this.open = true } })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value(this: HTMLDialogElement) { this.open = false } })
  window.location.hash = '/demo'
  render(<App />)
  expect(screen.getByRole('button', { name: '更多操作' })).toBeVisible()
  expect(screen.queryByRole('button', { name: '重新开始规划' })).not.toBeInTheDocument()
  const rename = within(screen.getByRole('heading', { name: zh.demoTitle })).getByRole('button', { name: zh.demoTitle })
  expect(rename).toHaveAttribute('aria-haspopup', 'dialog')
  fireEvent.click(rename)
  const dialog = within(screen.getByRole('dialog', { name: '修改小组名称' }))
  const input = dialog.getByRole('textbox', { name: '小组名称' })
  expect(input).toHaveValue(zh.demoTitle)
  fireEvent.change(input, { target: { value: '  周末小队  ' } })
  fireEvent.click(dialog.getByRole('button', { name: '保存' }))
  expect(await screen.findByRole('heading', { name: '周末小队' })).toBeVisible()
  expect(screen.getByRole('article', { name: zh.boardingPass }).querySelector('time')).toHaveAttribute('datetime', '2026-12-15')
})


test('demo reopening planning sits in the more menu and asks before it acts', () => {
  window.location.hash = '/demo'
  render(<App />)
  const more = screen.getByRole('button', { name: '更多操作' })
  expect(more).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(more)
  fireEvent.click(within(screen.getByRole('menu', { name: '更多操作' })).getByRole('menuitem', { name: '重新开始规划' }))
  const confirm = within(screen.getByRole('dialog', { name: '重新开始规划？' }))
  fireEvent.click(confirm.getByRole('button', { name: '取消' }))
  expect(screen.getByRole('article', { name: zh.boardingPass })).toBeVisible()
  fireEvent.click(more)
  fireEvent.click(screen.getByRole('menuitem', { name: '重新开始规划' }))
  fireEvent.click(within(screen.getByRole('dialog', { name: '重新开始规划？' })).getByRole('button', { name: '重新开始规划' }))
  expect(screen.getByRole('heading', { name: '重新开始规划' })).toBeVisible()
  expect(screen.queryByRole('article', { name: zh.boardingPass })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '回到示例行程' }))
  expect(screen.getByRole('article', { name: zh.boardingPass })).toBeVisible()
})

/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { LanguageProvider } from '../i18n/Language'

const { getSession, signInAnonymously, rpc, from } = vi.hoisted(() => ({
  getSession: vi.fn(),
  signInAnonymously: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
}))

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ auth: { getSession, signInAnonymously }, rpc, from }),
}))

vi.stubEnv('VITE_SUPABASE_URL', 'https://example.invalid')
vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-placeholder')
const { GroupPage, JoinPage, TripHome } = await import('./Trips')
const { listPastTrips, tallyVotes } = await import('./api')
const code = 'e'.repeat(32)
const groupId = '20000000-0000-4000-8000-000000000001'

beforeEach(() => {
  getSession.mockResolvedValue({ data: { session: null }, error: null })
  signInAnonymously.mockImplementation(async () => {
    getSession.mockResolvedValue({ data: { session: {} }, error: null })
    return { error: null }
  })
})

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  localStorage.clear()
})

function renderJoin() {
  render(<LanguageProvider><MemoryRouter initialEntries={['/join/' + code]}>
    <Routes>
      <Route path="/join/:code" element={<JoinPage />} />
      <Route path="/groups/:id" element={<h1>Group reached</h1>} />
    </Routes>
  </MemoryRouter></LanguageProvider>)
}

function submitName(name: string) {
  fireEvent.change(screen.getByRole('textbox'), { target: { value: name } })
  fireEvent.click(screen.getByRole('button', { name: '加入旅行小组' }))
}

test('joins with a trimmed name and an anonymous device session', async () => {
  rpc.mockResolvedValue({ data: { status: 'joined', groupId: 'group-id' }, error: null })
  renderJoin()
  submitName('  Ming  ')
  expect(await screen.findByRole('heading', { name: 'Group reached' })).toBeVisible()
  expect(signInAnonymously).toHaveBeenCalledOnce()
  expect(rpc).toHaveBeenCalledWith('join_group', { code, name: 'Ming', reclaim_member_id: null })
})

test('offers both choices on a duplicate and reclaims only on confirmation', async () => {
  rpc.mockResolvedValueOnce({ data: { status: 'duplicate', memberId: 'member-id', displayName: 'Ming' }, error: null })
  rpc.mockResolvedValueOnce({ data: { status: 'joined', groupId: 'group-id' }, error: null })
  renderJoin()
  submitName('ming')
  const reclaim = await screen.findByRole('button', { name: '我是Ming' })
  expect(screen.getByRole('button', { name: '换个名字' })).toBeVisible()
  expect(rpc).toHaveBeenCalledTimes(1)
  fireEvent.click(reclaim)
  expect(await screen.findByRole('heading', { name: 'Group reached' })).toBeVisible()
  expect(rpc).toHaveBeenLastCalledWith('join_group', { code, name: 'ming', reclaim_member_id: 'member-id' })
  expect(signInAnonymously).toHaveBeenCalledOnce()
})

test('lets a duplicate pick a different name without transferring a membership', async () => {
  rpc.mockResolvedValueOnce({ data: { status: 'duplicate', memberId: 'member-id', displayName: 'Ming' }, error: null })
  rpc.mockResolvedValueOnce({ data: { status: 'joined', groupId: 'group-id' }, error: null })
  renderJoin()
  submitName('Ming')
  fireEvent.click(await screen.findByRole('button', { name: '换个名字' }))
  expect(screen.getByRole('textbox')).toHaveFocus()
  submitName('Jia')
  expect(await screen.findByRole('heading', { name: 'Group reached' })).toBeVisible()
  expect(rpc).toHaveBeenLastCalledWith('join_group', { code, name: 'Jia', reclaim_member_id: null })
})

test('keeps an invalid invite on the join form', async () => {
  rpc.mockResolvedValue({ data: { status: 'invalid_invite' }, error: null })
  renderJoin()
  submitName('Ming')
  expect(await screen.findByRole('alert')).toHaveTextContent('此邀请码无效')
})

test('tallies each choice only for the requested proposal, starting at zero', () => {
  expect(tallyVotes([
    { proposal_id: 'p', member_id: 'a', choice: 'yes' },
    { proposal_id: 'p', member_id: 'b', choice: 'yes' },
    { proposal_id: 'p', member_id: 'c', choice: 'maybe' },
    { proposal_id: 'p', member_id: 'd', choice: 'no' },
    { proposal_id: 'other', member_id: 'a', choice: 'no' },
  ], 'p')).toEqual({ yes: 2, maybe: 1, no: 1 })
  expect(tallyVotes([], 'p')).toEqual({ yes: 0, maybe: 0, no: 0 })
})

test('rejects a group ID with misplaced hyphens without starting a session', async () => {
  render(<LanguageProvider><MemoryRouter initialEntries={['/groups/' + '-'.repeat(36)]}>
    <Routes><Route path="/groups/:id" element={<GroupPage />} /></Routes>
  </MemoryRouter></LanguageProvider>)
  expect(await screen.findByText('找不到该小组，或此浏览器尚未加入。')).toBeVisible()
  expect(getSession).not.toHaveBeenCalled()
})

test('rejects a whitespace-only group title before sending a create request', async () => {
  from.mockReturnValue({ select: () => ({ order: () => ({ order: () => ({
    range: async () => ({ data: [], error: null }),
  }) }) }) })
  render(<LanguageProvider><MemoryRouter><TripHome /></MemoryRouter></LanguageProvider>)
  fireEvent.change(screen.getByLabelText('小组名称'), { target: { value: '   ' } })
  fireEvent.change(screen.getByLabelText('你在小组中的名字'), { target: { value: 'Ming' } })
  fireEvent.click(screen.getByRole('button', { name: '创建旅行小组' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('请输入小组名称。')
  expect(rpc).not.toHaveBeenCalled()
})

function renderGroup() {
  render(<LanguageProvider><MemoryRouter initialEntries={['/groups/' + groupId]}>
    <Routes><Route path="/groups/:id" element={<GroupPage />} /></Routes>
  </MemoryRouter></LanguageProvider>)
}

test('locks every vote through the write and refresh', async () => {
  const votes: { proposal_id: string; member_id: string; choice: string }[] = []
  let finishRefresh: () => void = () => { throw new Error('Refresh has not started') }
  let finishVote: () => void = () => { throw new Error('Vote has not started') }
  const group = { id: groupId, title: 'Trip', dates: null, invite_code: code }
  const groupQuery = vi.fn().mockResolvedValueOnce({ data: group, error: null })
    .mockImplementationOnce(() => new Promise((resolve) => {
      finishRefresh = () => resolve({ data: group, error: null })
    }))

  from.mockImplementation((table: string) => {
    const query = {
      select: () => query, eq: () => query, order: () => query,
      maybeSingle: groupQuery,
      range: () => query,
      returns: () => query,
      then: (resolve: (response: { data: unknown[]; error: null }) => void) => resolve({
        data: table === 'votes' ? votes : table === 'proposals' ? [
          { id: 'first', destination: 'Beach' }, { id: 'second', destination: 'City' },
        ] : [],
        error: null,
      }),
    }
    return query
  })
  rpc.mockImplementation((name: string) => name === 'my_member'
    ? Promise.resolve({ data: 'ming', error: null })
    : new Promise((resolve) => {
      finishVote = () => {
        votes.push({ proposal_id: 'first', member_id: 'ming', choice: 'yes' })
        resolve({ data: null, error: null })
      }
    }))

  renderGroup()

  const [first, second] = await screen.findAllByRole('button', { name: '赞成 · 0' })
  fireEvent.click(first)
  expect(await screen.findByText('正在保存投票…')).toBeVisible()
  expect(first).toBeDisabled()
  expect(second).toBeDisabled()
  fireEvent.click(first)
  fireEvent.click(second)
  await act(async () => finishVote())
  expect(screen.getByText('正在刷新小组数据…')).toBeVisible()
  expect(first).toBeDisabled()
  expect(second).toBeDisabled()
  fireEvent.click(second)
  expect(rpc.mock.calls.filter(([name]) => name === 'cast_vote')).toHaveLength(1)
  await act(async () => finishRefresh())
  expect(await screen.findByRole('button', { name: '赞成 · 1', pressed: true })).toBeEnabled()
  expect(second).toBeEnabled()
})

function mockGroup(creator: string | null = 'ming', proposals = [
  { id: 'first', country_code: 'PT', start_date: '2028-03-01', end_date: '2028-03-02' },
] as { id: string; country_code?: string; start_date?: string; end_date?: string; destination?: string; rough_dates?: string }[]) {
  const insert = vi.fn().mockResolvedValue({ data: null, error: null })
  from.mockImplementation((table: string) => {
    const query = {
      select: () => query, eq: () => query, order: () => query, range: () => query,
      returns: () => query,
      then: (resolve: (value: { data: unknown[]; error: null }) => void) => resolve({
        data: table === 'proposals' ? proposals : [],
        error: null,
      }),
      maybeSingle: async () => ({
        data: { id: groupId, title: 'Trip', invite_code: code, creator_member_id: creator, status: 'planning' }, error: null,
      }),
      insert,
    }
    return query
  })
  rpc.mockResolvedValue({ data: 'ming', error: null })
  return insert
}

async function renderProposalForm() {
  const insert = mockGroup()
  renderGroup()
  const picker = await screen.findByRole('combobox')
  fireEvent.change(picker, { target: { value: 'PT' } })
  fireEvent.click(screen.getByRole('option', { name: '葡萄牙' }))
  return insert
}

function enterDate(which: 'start' | 'end', month: string, day: string) {
  const row = screen.getByRole('group', { name: which === 'start' ? '开始日期' : '结束日期' })
  fireEvent.change(row.querySelector('[placeholder="MM"]')!, { target: { value: month } })
  fireEvent.change(row.querySelector('[placeholder="DD"]')!, { target: { value: day } })
}

function submitProposal() {
  fireEvent.click(screen.getByRole('button', { name: '添加提议' }))
}

test('creates a group with just the group name and display name', async () => {
  rpc.mockResolvedValue({ data: 'group-id', error: null })
  render(<LanguageProvider><MemoryRouter><Routes>
    <Route path="/" element={<TripHome />} />
    <Route path="/groups/:id" element={<h1>Group reached</h1>} />
  </Routes></MemoryRouter></LanguageProvider>)
  fireEvent.change(screen.getByLabelText('小组名称'), { target: { value: 'Trip' } })
  fireEvent.change(screen.getByLabelText('你在小组中的名字'), { target: { value: 'Ming' } })
  fireEvent.click(screen.getByRole('button', { name: '创建旅行小组' }))
  expect(await screen.findByRole('heading', { name: 'Group reached' })).toBeVisible()
  expect(rpc).toHaveBeenCalledWith('create_group', { title: 'Trip', name: 'Ming', dates: null })
})

test.each([
  ['01', '01', '04', '01', '旅行最多为 60 天。'],
  ['02', '31', '', '', '请输入有效的开始日期。'],
  ['03', '09', '03', '08', '结束日期不能早于开始日期。'],
  ['03', '09', '04', '31', '请输入有效的结束日期。'],
  ['', '', '03', '08', '请先输入开始日期。'],
])('rejects invalid date entry %s-%s / %s-%s', async (startMonth, startDay, endMonth, endDay, error) => {
  const insert = await renderProposalForm()
  enterDate('start', startMonth, startDay)
  enterDate('end', endMonth, endDay)
  submitProposal()
  expect(await screen.findByRole('alert')).toHaveTextContent(error)
  expect(insert).not.toHaveBeenCalled()
})

test('advances from year to month and from month to day when full', async () => {
  await renderProposalForm()
  const row = screen.getByRole('group', { name: '开始日期' })
  const year = row.querySelector<HTMLInputElement>('input[placeholder="YYYY"]')!
  const month = row.querySelector('input[placeholder="MM"]')!
  const day = row.querySelector('input[placeholder="DD"]')!
  expect(year).toHaveValue(String(new Date().getFullYear()))
  year.focus()
  fireEvent.change(year, { target: { value: '2032' } })
  expect(month).toHaveFocus()
  fireEvent.change(month, { target: { value: '1a' } })
  expect(month).toHaveValue('1')
  expect(month).toHaveFocus()
  fireEvent.change(month, { target: { value: '12' } })
  expect(day).toHaveFocus()
})

test.each([
  ['year only', 'start', String(new Date().getFullYear() + 1), '', '', '请完整填写开始日期。'],
  ['edited then restored year', 'start', String(new Date().getFullYear()), '', '', '请完整填写开始日期。'],
  ['month only', 'end', undefined, '1', '', '请完整填写结束日期。'],
  ['month and day with the year cleared', 'start', '', '02', '28', '请完整填写开始日期。'],
  ['non-leap year', 'start', '2027', '02', '29', '请输入有效的开始日期。'],
  ['zero month', 'start', undefined, '00', '01', '请输入有效的开始日期。'],
  ['zero day', 'start', undefined, '01', '00', '请输入有效的开始日期。'],
] as const)('blocks and describes %s', async (scenario, endpoint, year, month, day, error) => {
  const insert = await renderProposalForm()
  const row = screen.getByRole('group', { name: endpoint === 'start' ? '开始日期' : '结束日期' })
  const yearInput = row.querySelector('input[placeholder="YYYY"]')!
  if (scenario === 'edited then restored year') {
    fireEvent.change(yearInput, { target: { value: '' } })
  }
  if (year !== undefined) fireEvent.change(yearInput, { target: { value: year } })
  enterDate(endpoint, month, day)
  submitProposal()

  expect(await screen.findByRole('alert')).toHaveTextContent(error)
  for (const input of row.querySelectorAll('input')) {
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription(error)
  }
  expect(insert).not.toHaveBeenCalled()
})

test('saves a proposal with leap-day start and end ISO dates', async () => {
  const insert = await renderProposalForm()
  for (const name of ['开始日期', '结束日期']) {
    const row = screen.getByRole('group', { name })
    fireEvent.change(row.querySelector('input[placeholder="YYYY"]')!, { target: { value: '2028' } })
  }
  enterDate('start', '02', '29')
  enterDate('end', '3', '1')
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '添加提议' })))

  expect(insert).toHaveBeenCalledWith(expect.objectContaining({
    group_id: groupId, member_id: 'ming', country_code: 'PT', destination: null,
    start_date: '2028-02-29', end_date: '2028-03-01',
  }))
})

test.each([
  ['zh', '葡萄牙', '葡萄牙'],
  ['zh', 'Portugal', '葡萄牙'],
  ['en', 'Portugal', 'Portugal'],
  ['en', 'hK', 'Hong Kong SAR China'],
])('filters the %s picker with %s', async (language, search, name) => {
  localStorage.setItem('tripmate-language', language)
  mockGroup()
  renderGroup()
  const picker = await screen.findByRole('combobox')
  fireEvent.change(picker, { target: { value: search } })
  expect(screen.getByRole('listbox')).toBeVisible()
  expect(screen.getAllByRole('option')).toHaveLength(1)
  expect(screen.getByRole('option', { name })).toBeVisible()
})

test('starts empty and opens all 249 options without selecting any', async () => {
  mockGroup()
  renderGroup()
  const picker = await screen.findByRole('combobox')
  expect(picker).toHaveValue('')
  expect(picker).toHaveAttribute('placeholder', '选择国家或地区')
  expect(picker).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  fireEvent.click(picker)
  expect(screen.getAllByRole('option')).toHaveLength(249)
  expect(screen.queryByRole('option', { selected: true })).not.toBeInTheDocument()
})

test.each(['', 'Atlantis', 'Portugal'])('requires picking an option and rejects unselected text %j', async (text) => {
  const insert = mockGroup()
  renderGroup()
  const picker = await screen.findByRole('combobox')
  if (text) fireEvent.change(picker, { target: { value: text } })
  enterDate('start', '03', '01')
  enterDate('end', '03', '02')
  submitProposal()
  expect(await screen.findByRole('alert')).toHaveTextContent('请从列表中选择国家或地区。')
  expect(picker).toHaveAccessibleDescription('请从列表中选择国家或地区。')
  expect(picker).toHaveAttribute('aria-invalid', 'true')
  expect(picker).toHaveFocus()
  expect(insert).not.toHaveBeenCalled()
})

test('editing a selected country clears its ISO value before submit', async () => {
  const insert = await renderProposalForm()
  const picker = screen.getByRole('combobox')
  expect(picker).toHaveValue('葡萄牙')
  enterDate('start', '03', '01')
  enterDate('end', '03', '02')
  fireEvent.change(picker, { target: { value: 'Atlantis' } })
  submitProposal()
  expect(await screen.findByRole('alert')).toHaveTextContent('请从列表中选择国家或地区。')
  expect(insert).not.toHaveBeenCalled()
})

test('uses arrow keys, Escape and Enter without submitting a proposal', async () => {
  const insert = mockGroup()
  renderGroup()
  const picker = await screen.findByRole('combobox')
  picker.focus()
  fireEvent.change(picker, { target: { value: 'portugal' } })
  const option = screen.getByRole('option', { name: '葡萄牙' })
  fireEvent.keyDown(picker, { key: 'ArrowDown' })
  expect(picker).toHaveAttribute('aria-activedescendant', option.id)
  fireEvent.keyDown(picker, { key: 'Escape' })
  expect(picker).toHaveAttribute('aria-expanded', 'false')
  expect(picker).not.toHaveAttribute('aria-activedescendant')
  expect(picker).toHaveValue('portugal')
  fireEvent.keyDown(picker, { key: 'ArrowUp' })
  expect(picker).toHaveAttribute('aria-activedescendant', option.id)
  fireEvent.keyDown(picker, { key: 'Enter' })
  expect(picker).toHaveValue('葡萄牙')
  expect(picker).toHaveAttribute('aria-expanded', 'false')
  expect(picker).toHaveFocus()
  expect(insert).not.toHaveBeenCalled()
})

test.each([['ming', true], ['someone-else', false]])('shows confirmation to the creator (%s)', async (creator, visible) => {
  mockGroup(creator)
  renderGroup()
  await screen.findByRole('heading', { name: 'Trip' })
  expect(Boolean(screen.queryByRole('button', { name: '确认旅行' }))).toBe(visible)
})


test.each([
  ['zh', '此小组尚未记录创建者。请联系站点管理员核实原创建者，恢复行程确认功能。'],
  ['en', 'This group has no creator on record. Ask the site owner to verify the original creator and restore trip confirmation.'],
])('explains missing creator ownership in %s', async (language, notice) => {
  localStorage.setItem('tripmate-language', language)
  mockGroup(null)
  renderGroup()
  expect(await screen.findByText(notice)).toBeVisible()
  expect(screen.queryByRole('button', { name: /确认旅行|Confirm trip/ })).not.toBeInTheDocument()
})

test('shows legacy dates only when structured dates are unavailable', async () => {
  mockGroup('ming', [
    { id: 'legacy', destination: 'Legacy stop', rough_dates: 'Mid June' },
    { id: 'new', destination: 'Current stop', rough_dates: 'Old estimate', country_code: 'PT',
      start_date: '2028-03-01', end_date: '2028-03-02' },
  ])
  renderGroup()
  expect(await screen.findByText('Mid June')).toBeVisible()
  expect(screen.getByText('2028-03-01')).toBeVisible()
  expect(screen.queryByText('Old estimate')).not.toBeInTheDocument()
})

test('confirmed discussion retains adopted places on the right map without repeating them in cards', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const proposal = {
    id: 'item-proposal', type: 'place', title: 'Visit the aquarium', body: null, day_date: '2028-03-02',
    time: null, cost_estimate: null, currency: null, created_by: 'other',
    created_at: new Date(Date.now() - 3_600_000).toISOString(),
    deadline_at: new Date(Date.now() + 82_800_000).toISOString(),
    status: 'open', as_proposal: true,
  }
  const data = {
    groups: { id: groupId, title: 'Trip', status: 'confirmed', confirmed_proposal_id: 'plan',
      creator_member_id: 'other', confirmed_at: '2028-02-01T12:00:00Z', invite_code: code },
    proposals: [{ id: 'plan', country_code: 'PT', start_date: '2028-03-01', end_date: '2028-03-02', item_type: null },
      { id: proposal.id, item_type: proposal.type }],
    members: [{ id: 'ming', display_name: 'Ming' }, { id: 'other', display_name: 'Oli' }],
    items: [], votes: [],
  }
  let adopted = false
  from.mockImplementation((table: keyof typeof data) => {
    const query = {
      select: () => query, eq: () => query, order: () => query, range: () => query, returns: () => query,
      maybeSingle: async () => ({ data: data[table], error: null }),
      then: (resolve: (value: { data: unknown; error: null }) => void) => resolve({ data: data[table], error: null }),
    }
    return query
  })
  rpc.mockImplementation(async (name: string) => {
    if (name === 'my_member') return { data: 'ming', error: null }
    if (name === 'read_checklist_reminders') return { data: [], error: null }
    if (name === 'discussion_vote') { adopted = true; return { data: 'adopted', error: null } }
    if (name === 'discussion_read') return { data: {
      proposals: [{ ...proposal, status: adopted ? 'adopted' : 'open' }],
      votes: [{ proposal_id: proposal.id, member_id: 'other', choice: 'adopt' }], comments: [], checklist: [], budget: [],
      items: adopted ? [{ id: 'one-adopted-row', type: 'place', title: proposal.title, day_date: proposal.day_date,
        body: null, time: null, cost_estimate: null, currency: null, lat: 38.76, lng: -9.09,
        place_label: proposal.title, meta: {} }] : [],
    }, error: null }
    throw new Error('Unexpected RPC: ' + name)
  })
  renderGroup()
  fireEvent.click(await screen.findByRole('button', { name: '讨论' }))
  fireEvent.click(screen.getByRole('tab', { name: /^投票中/ }))
  fireEvent.click(await screen.findByRole('button', { name: /^采纳 \(1\)/ }))
  fireEvent.click(screen.getByRole('tab', { name: '已结束' }))
  expect(await screen.findByText('已采纳')).toBeVisible()
  expect(rpc).toHaveBeenCalledWith('discussion_vote', {
    target_group: groupId, target_proposal: proposal.id, vote_choice: 'adopt',
  })
  fireEvent.click(screen.getByRole('button', { name: '行程' }))
  expect(screen.getAllByRole('button', { name: /地图标记.*Visit the aquarium/ })).toHaveLength(1)
  const days = within(screen.getByRole('group', { name: '按日期查看行程' }))
  fireEvent.click(days.getByRole('button', { name: /^第1天/ }))
  expect(screen.queryByText(proposal.title)).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: '预算清单' })).not.toBeInTheDocument()
  fireEvent.click(days.getByRole('button', { name: /^第2天/ }))
  fireEvent.click(screen.getByText('当天地图', { selector: 'summary span' }))
  expect(screen.getAllByRole('button', { name: /地图标记.*Visit the aquarium/ })).toHaveLength(1)
})

test('history uses the existing session and requests only confirmed member trip summaries', async () => {
  expect(await listPastTrips()).toEqual([])
  expect(from).not.toHaveBeenCalled()
  expect(signInAnonymously).not.toHaveBeenCalled()

  getSession.mockResolvedValue({ data: { session: {} }, error: null })
  vi.setSystemTime(new Date(2026, 11, 3, 12))
  try {
    const plan = (start_date: string, end_date: string) => ({ country_code: 'PT', start_date, end_date })
    const select = vi.fn(() => query)
    const eq = vi.fn(() => query)
    const rows = [
      { id: 'older', title: 'September', plan: plan('2026-09-01', '2026-09-08') },
      { id: 'invalid', title: 'Invalid dates', plan: plan('2026-10-03', '2026-09-03') },
      { id: 'return-today', title: 'Not done', plan: plan('2026-12-01', '2026-12-03') },
      { id: 'later', title: 'Upcoming', plan: plan('2026-12-05', '2026-12-06') },
      { id: 'no-plan', title: 'Tentative', plan: null },
      { id: 'newer', title: 'November', plan: plan('2026-11-01', '2026-11-08') },
    ]
    const query = {
      select, eq, order: () => query, range: () => query,
      returns: async () => ({ data: rows, error: null }),
    }
    from.mockReturnValue(query)
    expect((await listPastTrips()).map(({ title, to }) => [title, to]))
      .toEqual([['November', '/groups/newer/past'], ['September', '/groups/older/past']])
    expect(from).toHaveBeenCalledExactlyOnceWith('groups')
    expect(select).toHaveBeenCalledExactlyOnceWith('id,title,plan:proposals!groups_confirmed_proposal(country_code,start_date,end_date)')
    expect(eq).toHaveBeenCalledExactlyOnceWith('status', 'confirmed')
    expect(rpc).not.toHaveBeenCalled()
  } finally {
    vi.useRealTimers()
  }
})

test('a former group opens only its itinerary and the return link restores the source group history', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.setSystemTime(new Date(2026, 11, 3, 12))
  const previous = '20000000-0000-4000-8000-000000000002'
  const plan = (group: string) => group === previous
    ? { id: 'old', country_code: 'PT', start_date: '2026-09-01', end_date: '2026-09-03' }
    : { id: 'current', country_code: 'PT', start_date: '2026-12-15', end_date: '2026-12-21' }
  const title = (group: string) => group === previous ? '秋日旧行程' : '当前行程'
  getSession.mockResolvedValue({ data: { session: {} }, error: null })
  rpc.mockImplementation(async (name: string) => ({ error: null, data: name === 'my_member' ? 'ming' : null }))
  from.mockImplementation((table: string) => {
    let id = groupId
    const query = {
      select: () => query,
      order: () => query, range: () => query, returns: () => query,
      eq(column: string, value: string) {
        if (column === 'id' || column === 'group_id') id = value
        return query
      },
      maybeSingle: async () => ({ data: { id, title: title(id), creator_member_id: 'ming', status: 'confirmed',
        confirmed_proposal_id: plan(id).id, confirmed_at: '2026-08-01T12:00:00Z', invite_code: code }, error: null }),
      then: (resolve: (value: { data: unknown; error: null }) => void) => resolve({
        data: table === 'groups' ? [{ id: previous, title: title(previous), plan: plan(previous) }]
          : table === 'proposals' ? [plan(id)] : [], error: null,
      }),
    }
    return query
  })
  try {
    render(<LanguageProvider><MemoryRouter initialEntries={['/groups/' + groupId]}>
      <Routes><Route path="/groups/:id" element={<GroupPage />} />
        <Route path="/groups/:id/past" element={<GroupPage archive />} /></Routes>
    </MemoryRouter></LanguageProvider>)
    fireEvent.click(await screen.findByRole('button', { name: '时间线' }))
    const historic = await screen.findByRole('link', { name: /秋日旧行程/ })
    expect(historic).toHaveAttribute('href', '/groups/' + previous + '/past')
    fireEvent.click(historic)
    expect(await screen.findByRole('heading', { name: '秋日旧行程', level: 1 })).toBeVisible()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '重新开始规划' })).not.toBeInTheDocument()
    const back = screen.getByRole('link', { name: '返回历史旅行' })
    expect(back).toHaveAttribute('href', '/groups/' + groupId + '?tab=history')
    fireEvent.click(back)
    expect(await screen.findByRole('heading', { name: '历史旅行', level: 2 })).toBeVisible()
    expect(screen.getByRole('heading', { name: '当前行程', level: 1 })).toBeVisible()
    expect(await screen.findByRole('link', { name: /秋日旧行程/ })).toBeVisible()
  } finally {
    vi.useRealTimers()
  }
})

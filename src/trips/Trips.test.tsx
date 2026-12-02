/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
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
const { tallyVotes } = await import('./api')
const code = 'e'.repeat(32)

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
  await screen.findByText('你还没有加入旅行小组。')
  fireEvent.change(screen.getByLabelText('小组名称'), { target: { value: '   ' } })
  fireEvent.change(screen.getByLabelText('你在小组中的名字'), { target: { value: 'Ming' } })
  fireEvent.click(screen.getByRole('button', { name: '创建旅行小组' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('请输入小组名称。')
  expect(rpc).not.toHaveBeenCalled()
})

test('locks every vote through the write and refresh and rejects a blank destination', async () => {
  const id = '20000000-0000-4000-8000-000000000001'
  const votes: { proposal_id: string; member_id: string; choice: string }[] = []
  let finishRefresh: () => void = () => { throw new Error('Refresh has not started') }
  let finishVote: () => void = () => { throw new Error('Vote has not started') }
  const group = { id, title: 'Trip', dates: null, invite_code: code }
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

  render(<LanguageProvider><MemoryRouter initialEntries={['/groups/' + id]}>
    <Routes><Route path="/groups/:id" element={<GroupPage />} /></Routes>
  </MemoryRouter></LanguageProvider>)

  const [first, second] = await screen.findAllByRole('button', { name: '赞成 · 0' })
  fireEvent.change(screen.getByLabelText('目的地'), { target: { value: '   ' } })
  fireEvent.click(screen.getByRole('button', { name: '添加提议' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('请输入目的地。')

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

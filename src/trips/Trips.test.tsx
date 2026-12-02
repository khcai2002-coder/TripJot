/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { LanguageProvider } from '../i18n/Language'

const { getSession, signInAnonymously, rpc } = vi.hoisted(() => ({
  getSession: vi.fn(),
  signInAnonymously: vi.fn(),
  rpc: vi.fn(),
}))

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ auth: { getSession, signInAnonymously }, rpc }),
}))

vi.stubEnv('VITE_SUPABASE_URL', 'https://example.invalid')
vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-placeholder')
const { JoinPage } = await import('./Trips')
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

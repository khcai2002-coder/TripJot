/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { LanguageProvider } from '../i18n/Language'
import type { AuthState } from '../auth/AuthContext'

const mockAuthState = vi.hoisted(() => ({
  current: {
    authReady: true,
    user: { uid: 'user-1', displayName: 'Ming', email: 'ming@example.com' } as AuthState['user'],
    hasDriveToken: true,
    isSigningIn: false,
    authError: null,
    signIn: vi.fn().mockResolvedValue(true),
    signInAsGuest: vi.fn().mockResolvedValue(true),
    signInWithEmail: vi.fn().mockResolvedValue(true),
    signUpWithEmail: vi.fn().mockResolvedValue(true),
    connectDrive: vi.fn().mockResolvedValue(true),
    clearAuthError: vi.fn(),
    signOut: vi.fn().mockResolvedValue(undefined),
  } as AuthState,
}))

const mockApi = vi.hoisted(() => ({
  isConfigured: vi.fn(() => true),
  createGroup: vi.fn(),
  joinGroup: vi.fn(),
  listGroups: vi.fn(),
  loadTrip: vi.fn(),
  addProposal: vi.fn(),
  castVote: vi.fn(),
  confirmTrip: vi.fn(),
  reopenTrip: vi.fn(),
  renameGroup: vi.fn(),
  performDiscussionAction: vi.fn(),
}))

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => mockAuthState.current,
}))

vi.mock('./api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./api')>()
  return {
    ...actual,
    ...mockApi,
  }
})

const { GroupPage, GroupsPage, JoinPage, TripHome } = await import('./Trips')
const { tallyVotes } = await import('./api')
const code = 'e'.repeat(32)
const groupId = '20000000-0000-4000-8000-000000000001'

beforeEach(() => {
  mockAuthState.current = {
    authReady: true,
    user: { uid: 'user-1', displayName: 'Ming', email: 'ming@example.com' } as AuthState['user'],
    hasDriveToken: true,
    isSigningIn: false,
    authError: null,
    signIn: vi.fn().mockResolvedValue(true),
    signInAsGuest: vi.fn().mockResolvedValue(true),
    signInWithEmail: vi.fn().mockResolvedValue(true),
    signUpWithEmail: vi.fn().mockResolvedValue(true),
    connectDrive: vi.fn().mockResolvedValue(true),
    clearAuthError: vi.fn(),
    signOut: vi.fn().mockResolvedValue(undefined),
  }
  mockApi.isConfigured.mockReturnValue(true)
  mockApi.listGroups.mockResolvedValue([])
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  localStorage.clear()
})

test('offers Guest, Email/Password, and Google Sign-In when signed out plus the offline Portugal demo', () => {
  mockAuthState.current = { ...mockAuthState.current, user: null, hasDriveToken: false }
  render(
    <LanguageProvider>
      <MemoryRouter initialEntries={['/']}>
        <TripHome />
      </MemoryRouter>
    </LanguageProvider>,
  )
  const guestBtn = screen.getByRole('button', { name: '游客一键进入' })
  expect(guestBtn).toBeVisible()
  fireEvent.click(guestBtn)
  expect(mockAuthState.current.signInAsGuest).toHaveBeenCalledOnce()

  const emailInput = screen.getByLabelText('邮箱地址（支持 QQ / 163 / Outlook 等）')
  const passwordInput = screen.getByLabelText('密码（至少 6 位）')
  const emailSubmit = screen.getByRole('button', { name: '邮箱登录' })

  // Invalid email shows inline alert and blocks submission
  fireEvent.change(emailInput, { target: { value: 'invalid-email' } })
  fireEvent.change(passwordInput, { target: { value: '123456' } })
  fireEvent.click(emailSubmit)
  expect(screen.getByRole('alert')).toHaveTextContent('请输入有效的邮箱地址。')
  expect(mockAuthState.current.signInWithEmail).not.toHaveBeenCalled()

  // Valid QQ email signs in
  fireEvent.change(emailInput, { target: { value: '12345678@qq.com' } })
  fireEvent.click(emailSubmit)
  expect(mockAuthState.current.signInWithEmail).toHaveBeenCalledWith('12345678@qq.com', '123456')

  // Switching to sign-up calls signUpWithEmail
  fireEvent.click(screen.getByRole('button', { name: '还没有邮箱账号？去注册' }))
  fireEvent.click(screen.getByRole('button', { name: '注册邮箱账号' }))
  expect(mockAuthState.current.signUpWithEmail).toHaveBeenCalledWith('12345678@qq.com', '123456')

  const signInBtn = screen.getByRole('button', { name: '使用 Google 登录' })
  expect(signInBtn).toBeVisible()
  fireEvent.click(signInBtn)
  expect(mockAuthState.current.signIn).toHaveBeenCalledOnce()
  expect(screen.getByRole('link', { name: '离线体验葡萄牙示例行程' })).toHaveAttribute('href', '/demo')
})

test('creates a trip group when signed in with Google', async () => {
  mockApi.createGroup.mockResolvedValueOnce(groupId)
  render(
    <LanguageProvider>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<TripHome />} />
          <Route path="/groups/:id" element={<h1>Created group page</h1>} />
        </Routes>
      </MemoryRouter>
    </LanguageProvider>,
  )
  fireEvent.change(screen.getByLabelText('小组名称'), { target: { value: '秋日关西行' } })
  fireEvent.change(screen.getByLabelText('你在小组中的名字'), { target: { value: 'Ming' } })
  fireEvent.click(screen.getByRole('button', { name: '创建旅行小组' }))
  expect(await screen.findByRole('heading', { name: 'Created group page' })).toBeVisible()
  expect(mockApi.createGroup).toHaveBeenCalledWith('秋日关西行', 'Ming')
})

test('joins a group via 32-hex invite code', async () => {
  mockApi.joinGroup.mockResolvedValueOnce({ status: 'joined', groupId })
  render(
    <LanguageProvider>
      <MemoryRouter initialEntries={['/join/' + code]}>
        <Routes>
          <Route path="/join/:code" element={<JoinPage />} />
          <Route path="/groups/:id" element={<h1>Group reached</h1>} />
        </Routes>
      </MemoryRouter>
    </LanguageProvider>,
  )
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '  Ming  ' } })
  fireEvent.click(screen.getByRole('button', { name: '加入旅行小组' }))
  expect(await screen.findByRole('heading', { name: 'Group reached' })).toBeVisible()
  expect(mockApi.joinGroup).toHaveBeenCalledWith(code, '  Ming  ', undefined)
})

test('shows alert for invalid invite code', async () => {
  mockApi.joinGroup.mockResolvedValueOnce({ status: 'invalid_invite' })
  render(
    <LanguageProvider>
      <MemoryRouter initialEntries={['/join/' + code]}>
        <Routes>
          <Route path="/join/:code" element={<JoinPage />} />
        </Routes>
      </MemoryRouter>
    </LanguageProvider>,
  )
  fireEvent.click(screen.getByRole('button', { name: '加入旅行小组' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('此邀请码无效')
})

test('lists groups for the signed-in Google user', async () => {
  mockApi.listGroups.mockResolvedValueOnce([{ id: groupId, title: '葡萄牙七日' }])
  render(
    <LanguageProvider>
      <MemoryRouter initialEntries={['/groups']}>
        <GroupsPage />
      </MemoryRouter>
    </LanguageProvider>,
  )
  expect(await screen.findByRole('link', { name: '葡萄牙七日' })).toHaveAttribute('href', `/groups/${groupId}`)
})

test('renders planning group with proposals, voting, and creator confirm control', async () => {
  mockApi.loadTrip.mockResolvedValue({
    group: {
      id: groupId,
      title: '葡萄牙七日',
      invite_code: code,
      creator_member_id: 'user-1',
      status: 'planning',
      confirmed_proposal_id: null,
      confirmed_at: null,
    },
    items: [],
    memberId: 'user-1',
    members: [{ id: 'user-1', display_name: 'Ming' }],
    proposals: [{
      id: 'p1',
      destination: '里斯本',
      country_code: 'PT',
      rough_dates: null,
      start_date: '2027-05-01',
      end_date: '2027-05-07',
      budget_estimate: '1200 EUR',
      note: '老城漫步',
    }],
    votes: [{ proposal_id: 'p1', member_id: 'user-1', choice: 'yes' }],
    discussion: null,
  })
  render(
    <LanguageProvider>
      <MemoryRouter initialEntries={['/groups/' + groupId]}>
        <Routes>
          <Route path="/groups/:id" element={<GroupPage />} />
        </Routes>
      </MemoryRouter>
    </LanguageProvider>,
  )
  expect(await screen.findByRole('heading', { name: '葡萄牙 · 里斯本' })).toBeVisible()
  expect(screen.getByRole('button', { name: '赞成 · 1' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: '确认旅行' })).toBeEnabled()
})

test('tallies each choice only for the requested proposal, starting at zero', () => {
  expect(tallyVotes([
    { proposal_id: 'p', member_id: 'a', choice: 'yes' },
    { proposal_id: 'p', member_id: 'b', choice: 'yes' },
    { proposal_id: 'p', member_id: 'c', choice: 'maybe' },
    { proposal_id: 'other', member_id: 'd', choice: 'no' },
  ], 'p')).toEqual({ yes: 2, maybe: 1, no: 0 })
})

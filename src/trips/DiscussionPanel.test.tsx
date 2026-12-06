// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { LanguageProvider } from '../i18n/Language'
import { DiscussionPanel, formatTimeRemaining } from './DiscussionPanel'
import type { DiscussionAction, DiscussionSnapshot } from './phase4'

const memberId = 'me'
const otherId = 'other'
const openId = 'a'
const closedId = 'b'
const future = () => new Date(Date.now() + 86_000_000).toISOString()

function snapshot(): DiscussionSnapshot {
  const common = {
    type: 'stay',
    title: 'River house',
    body: 'Room for everyone',
    day_date: '2026-12-15',
    time: null,
    cost_estimate: 80,
    currency: 'EUR',
    created_by: otherId,
    created_at: new Date().toISOString(),
    deadline_at: future(),
    as_proposal: true,
  } as const
  return {
    memberId,
    members: [{ id: memberId, display_name: 'Ming' }, { id: otherId, display_name: '嘉嘉' }],
    proposals: [
      { ...common, id: openId, status: 'open' },
      { ...common, id: closedId, type: 'see', title: 'Already decided', status: 'adopted' },
    ],
    votes: [{ proposal_id: openId, member_id: memberId, choice: 'adopt' }],
    comments: [
      { id: 'comment-me', proposal_id: openId, member_id: memberId, body: 'My comment', created_at: common.created_at },
      { id: 'comment-other', proposal_id: openId, member_id: otherId, body: 'Their comment', created_at: common.created_at },
    ],
    checklist: [],
    budget: [],
    items: [],
  }
}

afterEach(() => {
  cleanup()
  localStorage.clear()
})

function openPanel(language: 'zh' | 'en' = 'en', data = snapshot()) {
  localStorage.setItem('tripmate-language', language)
  const perform = vi.fn<(action: DiscussionAction) => Promise<boolean>>().mockResolvedValue(true)
  render(<LanguageProvider><DiscussionPanel snapshot={data} start="2026-12-15" end="2026-12-17" perform={perform} /></LanguageProvider>)
  return perform
}

function arrangementForm(name = 'Add arrangement') {
  fireEvent.click(screen.getByRole('button', { name }))
  return screen.getByRole('form', { name })
}

test('opens on voting, with new arrangements in a sheet behind the add button', () => {
  openPanel()
  expect(screen.getByRole('tab', { name: /^Voting/ })).toHaveAttribute('aria-selected', 'true')
  expect(screen.queryByRole('form', { name: 'Add arrangement' })).not.toBeInTheDocument()
  const add = screen.getByRole('button', { name: 'Add arrangement' })
  expect(add).toHaveAttribute('aria-haspopup', 'dialog')
  fireEvent.click(add)
  expect(screen.getByRole('dialog', { name: 'Add arrangement' })).toBeVisible()
  expect(arrangementForm()).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(screen.queryByRole('form', { name: 'Add arrangement' })).not.toBeInTheDocument()
})

test('shows English vote counts and who voted, lets the member change their vote or manage their own comment', async () => {
  const perform = openPanel()
  fireEvent.click(screen.getByRole('tab', { name: /^Voting/ }))
  const open = screen.getByRole('region', { name: 'Open proposals' })
  expect(within(open).getByRole('button', { name: 'Adopt (1)', pressed: true })).toBeVisible()
  expect(within(open).getByRole('button', { name: 'Do not adopt (0)', pressed: false })).toBeVisible()
  expect(within(open).getAllByText('Ming', { exact: true }).length).toBeGreaterThan(1)
  expect(within(open).getAllByText('嘉嘉', { exact: true }).length).toBeGreaterThan(1)
  expect(within(open).getByText(/\d\d:\d\d:\d\d/)).toBeVisible()
  fireEvent.click(within(open).getByRole('button', { name: 'Do not adopt (0)' }))
  expect(perform).toHaveBeenLastCalledWith({ kind: 'vote', proposalId: openId, choice: 'reject' })
  const comment = within(open).getByRole('textbox', { name: 'Write a comment' })
  await waitFor(() => expect(comment).toBeEnabled())
  fireEvent.change(comment, { target: { value: 'Adding a tip' } })
  fireEvent.click(within(open).getByRole('button', { name: 'Post comment' }))
  expect(perform).toHaveBeenLastCalledWith({ kind: 'comment', proposalId: openId, body: 'Adding a tip' })
  await waitFor(() => expect(comment).toHaveValue(''))
  expect(within(open).getAllByRole('button', { name: 'Delete comment' })).toHaveLength(1)
  fireEvent.click(within(open).getByRole('button', { name: 'Delete comment' }))
  expect(perform).toHaveBeenLastCalledWith({ kind: 'removeComment', commentId: 'comment-me' })
  await waitFor(() => expect(comment).toBeEnabled())
  fireEvent.click(screen.getByRole('tab', { name: 'Closed' }))
  expect(within(screen.getByRole('region', { name: 'Closed proposals' })).getByText('Adopted')).toBeVisible()
})

test('only the proposer sees a cancel button on an open proposal, and must confirm', async () => {
  const data = snapshot()
  data.proposals = [...data.proposals, { ...data.proposals[0], id: 'mine', title: 'My idea', created_by: memberId }]
  const perform = openPanel('en', data)
  const open = screen.getByRole('region', { name: 'Open proposals' })
  const theirs = within(open).getByRole('article', { name: 'River house' })
  expect(within(theirs).queryByRole('button', { name: 'Cancel proposal' })).not.toBeInTheDocument()
  const mine = within(open).getByRole('article', { name: 'My idea' })
  fireEvent.click(within(mine).getByRole('button', { name: 'Cancel proposal' }))
  expect(perform).not.toHaveBeenCalled()
  fireEvent.click(within(mine).getByRole('button', { name: 'Keep it' }))
  expect(perform).not.toHaveBeenCalled()
  fireEvent.click(within(mine).getByRole('button', { name: 'Cancel proposal' }))
  fireEvent.click(within(mine).getByRole('button', { name: 'Yes, cancel it' }))
  expect(perform).toHaveBeenLastCalledWith({ kind: 'cancelProposal', proposalId: 'mine' })
  await waitFor(() => expect(within(mine).getByRole('button', { name: 'Yes, cancel it' })).toBeEnabled())
})

test('the cancel button is in Chinese and hidden on closed proposals', () => {
  const data = snapshot()
  data.proposals = data.proposals.map(p => ({ ...p, created_by: memberId }))
  openPanel('zh', data)
  expect(screen.getAllByRole('button', { name: '取消提议' })).toHaveLength(1)
  fireEvent.click(screen.getByRole('tab', { name: /^已结束/ }))
  expect(screen.queryByRole('button', { name: '取消提议' })).not.toBeInTheDocument()
})

test('the single arrangement form defaults to direct and only requests a vote when selected, in Chinese', async () => {
  const perform = openPanel('zh')
  const form = arrangementForm('新增安排')
  expect(screen.queryByText('新增时间线')).not.toBeInTheDocument()
  expect(screen.queryByText('新增提议')).not.toBeInTheDocument()
  const checkbox = within(form).getByRole('checkbox', { name: '发起投票' })
  expect(checkbox).not.toBeChecked()
  fireEvent.change(within(form).getByLabelText('标题'), { target: { value: '早午餐' } })
  fireEvent.click(within(form).getByRole('radio', { name: '第2天' }))
  fireEvent.change(within(form).getByLabelText('时间'), { target: { value: '11:15' } })
  fireEvent.click(within(form).getByRole('button', { name: '直接加入' }))
  expect(perform).toHaveBeenLastCalledWith({
    kind: 'add', entry: { type: 'place', simple_proposal: true, arrangement: true, title: '早午餐', day_date: '2026-12-16', time: '11:15', as_proposal: false },
  })
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('已加入时间线，无需投票。'))
  expect(within(form).getByLabelText('标题')).toHaveValue('')
  fireEvent.click(screen.getByRole('button', { name: '新增安排' }))
  fireEvent.change(within(form).getByLabelText('标题'), { target: { value: '音乐会' } })
  fireEvent.click(within(form).getByRole('radio', { name: '第2天' }))
  fireEvent.click(checkbox)
  fireEvent.click(within(form).getByRole('button', { name: '送交投票' }))
  expect(perform).toHaveBeenLastCalledWith({
    kind: 'add', entry: expect.objectContaining({ type: 'place', simple_proposal: true, arrangement: true, title: '音乐会', as_proposal: true }),
  })
})

test('arrangements require only the day and title, without a category', async () => {
  const perform = openPanel()
  const form = arrangementForm()
  expect(within(form).queryByLabelText('Type')).not.toBeInTheDocument()
  expect(within(form).getByRole('button', { name: 'Add directly' })).toBeDisabled()
  fireEvent.change(within(form).getByLabelText('Title'), { target: { value: 'Walk after lunch' } })
  expect(within(form).getByRole('button', { name: 'Add directly' })).toBeDisabled()
  fireEvent.click(within(form).getByRole('radio', { name: 'Day 2' }))
  fireEvent.click(within(form).getByRole('button', { name: 'Add directly' }))
  expect(perform).toHaveBeenLastCalledWith({ kind: 'add', entry: {
    type: 'place', title: 'Walk after lunch', day_date: '2026-12-16', simple_proposal: true, arrangement: true, as_proposal: false,
  } })
  await waitFor(() => expect(within(form).getByLabelText('Title')).toHaveValue(''))
})

test('elapsed proposals cannot be voted on until the snapshot reports the result', () => {
  const data = snapshot()
  data.proposals[0] = { ...data.proposals[0], deadline_at: new Date(0).toISOString() }
  openPanel('en', data)
  fireEvent.click(screen.getByRole('tab', { name: /^Voting/ }))
  const open = screen.getByRole('region', { name: 'Open proposals' })
  expect(within(open).getByRole('button', { name: 'Adopt (1)' })).toBeDisabled()
  expect(within(open).getByText('Voting ended; awaiting the result.')).toBeVisible()
  expect(formatTimeRemaining('2026-12-03T00:01:01Z', Date.parse('2026-12-03T00:00:00Z'))).toBe('00:01:01')
})

test('an unresolved name and an amount without currency can still be saved', async () => {
  const perform = openPanel()
  const form = arrangementForm()
  fireEvent.change(within(form).getByLabelText('Title'), { target: { value: 'Meet for coffee' } })
  fireEvent.click(within(form).getByRole('radio', { name: 'Day 2' }))
  fireEvent.change(within(form).getByLabelText('Place'), { target: { value: '  Local café  ' } })
  fireEvent.change(within(form).getByLabelText('Estimated cost'), { target: { value: '12.50' } })
  expect(within(form).queryByLabelText(/latitude|longitude/i)).not.toBeInTheDocument()
  fireEvent.submit(form)
  expect(perform).toHaveBeenCalledWith({ kind: 'add',
    entry: { type: 'place', title: 'Meet for coffee', day_date: '2026-12-16', location_name: '  Local café  ',
      cost_estimate: 12.5, simple_proposal: true, arrangement: true, as_proposal: false } })
  await waitFor(() => expect(within(form).getByLabelText('Title')).toHaveValue(''))
})

test('place search is debounced and selecting a matching name does not overwrite the label', async () => {
  vi.useFakeTimers()
  const fetchPlace = vi.fn(async (_url: URL) => new Response(JSON.stringify({ features: [{
    geometry: { type: 'Point', coordinates: [-9.14, 38.72] },
    properties: { name: 'Lisboa', country: 'Portugal' },
  }] })))
  vi.stubGlobal('fetch', fetchPlace)
  try {
    const perform = openPanel()
    const form = arrangementForm()
    fireEvent.click(within(form).getByRole('radio', { name: 'Day 2' }))
    fireEvent.change(within(form).getByLabelText('Title'), { target: { value: 'Meet there' } })
    const input = within(form).getByLabelText('Place')
    fireEvent.change(input, { target: { value: 'Lis' } })
    await act(async () => { await vi.advanceTimersByTimeAsync(500) })
    expect(fetchPlace).not.toHaveBeenCalled()
    fireEvent.change(input, { target: { value: '  Lisbon abc  ' } })
    await act(async () => { await vi.advanceTimersByTimeAsync(805) })
    expect(fetchPlace).toHaveBeenCalledTimes(1)
    expect(fetchPlace.mock.calls[0][0].searchParams.get('q')).toBe('Lisbon abc')
    fireEvent.click(within(form).getByRole('button', { name: 'Lisboa, Portugal' }))
    expect(input).toHaveValue('  Lisbon abc  ')
    fireEvent.submit(form)
    expect(perform).toHaveBeenCalledWith({ kind: 'add', entry: { type: 'place',
      title: 'Meet there', day_date: '2026-12-16', location_name: '  Lisbon abc  ', lng: -9.14, lat: 38.72, simple_proposal: true, arrangement: true, as_proposal: false } })
    await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
    expect(fetchPlace).toHaveBeenCalledTimes(1)
  } finally {
    cleanup()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
})

test('arrangement photos are optional, removable and submitted with the arrangement', async () => {
  const perform = openPanel()
  const form = arrangementForm()
  const photos = within(form).getByLabelText('Photos (optional)')
  expect(photos).not.toBeRequired()
  expect(photos).toHaveAttribute('multiple')
  const first = new File(['one'], 'one.png', { type: 'image/png' })
  const second = new File(['two'], 'two.png', { type: 'image/png' })
  fireEvent.change(photos, { target: { files: [first, second] } })
  fireEvent.click(within(form).getByRole('button', { name: 'Remove one.png' }))
  fireEvent.change(within(form).getByLabelText('Title'), { target: { value: 'Sunset' } })
  fireEvent.click(within(form).getByRole('radio', { name: 'Day 2' }))
  fireEvent.click(within(form).getByRole('button', { name: 'Add directly' }))
  expect(perform).toHaveBeenLastCalledWith(expect.objectContaining({ files: [second] }))
  await waitFor(() => expect(within(form).queryByText('two.png')).not.toBeInTheDocument())
})

test('folder tabs open one page, support keyboard navigation, and the sheet keeps an unfinished draft', () => {
  openPanel()
  const list = screen.getByRole('tablist')
  const [open, closed, , budget] = within(list).getAllByRole('tab')
  expect(open).toHaveAttribute('aria-selected', 'true')
  fireEvent.keyDown(open, { key: 'ArrowRight' })
  expect(closed).toHaveFocus()
  expect(screen.getByRole('tabpanel')).toHaveAccessibleName('Closed')
  fireEvent.keyDown(closed, { key: 'End' })
  expect(budget).toHaveFocus()
  expect(screen.getByRole('tabpanel')).toHaveAccessibleName('Budget')
  fireEvent.keyDown(budget, { key: 'Home' })
  expect(screen.getByRole('tabpanel')).toHaveAccessibleName(/^Voting/)
  const form = arrangementForm()
  fireEvent.change(within(form).getByLabelText('Title'), { target: { value: 'Unfinished note' } })
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(arrangementForm()).toBeVisible()
  expect(screen.getByLabelText('Title')).toHaveValue('Unfinished note')
})

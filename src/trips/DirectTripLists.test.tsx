// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { LanguageProvider } from '../i18n/Language'
import { DirectTripLists, dueReminders } from './DirectTripLists'
import type { DiscussionAction, DiscussionSnapshot } from './phase4'
import { applyDemoDiscussion } from './phase4Demo'

const snapshot: DiscussionSnapshot = {
  memberId: 'ming',
  members: [{ id: 'ming', display_name: 'Ming' }, { id: 'jia', display_name: 'Jia' }],
  proposals: [], votes: [], comments: [], items: [],
  checklist: [
    { id: 'pack', text: 'Pack', created_by: 'jia', ticked_by: null, ticked_at: null, ticked_members: [] },
    { id: 'tickets', text: 'Get tickets', created_by: 'ming', ticked_by: 'jia', ticked_at: '2026-12-03T00:00:00Z', ticked_members: ['jia'] },
    { id: 'rooms', text: 'Book rooms', created_by: 'jia', ticked_by: 'ming', ticked_at: '2026-12-03T00:00:00Z', ticked_members: ['ming','jia'] },
  ],
  budget: [
    { id: 'flight', title: 'Plane', category: 'flight', amount: 2.1, currency: 'EUR' },
    { id: 'meal', title: 'Lunch', category: 'food', amount: 3.2, currency: 'EUR' },
    { id: 'bus', title: 'Bus', category: 'other', amount: 4.05, currency: 'USD' },
  ],
}

afterEach(() => {
  cleanup()
  localStorage.clear()
})

function setup(language: 'zh' | 'en' = 'en', manage = false, data = snapshot, section?: 'checklist' | 'budget') {
  localStorage.setItem('tripmate-language', language)
  const perform = vi.fn<(action: DiscussionAction) => Promise<boolean>>().mockResolvedValue(true)
  render(<LanguageProvider><DirectTripLists snapshot={data} perform={perform} manage={manage} section={section} /></LanguageProvider>)
  return perform
}

test('shows a personal toggle independently of the other member avatars', async () => {
  const perform = setup()
  const list = within(screen.getByRole('region', { name: 'Checklist' }))
  const mark = list.getByRole('button', { name: 'Tick: Pack', pressed: false })
  const theirs = list.getByRole('button', { name: 'Tick: Get tickets', pressed: false })
  expect(theirs).toBeEnabled()
  expect(within(theirs).queryByRole('img')).not.toBeInTheDocument()
  expect(list.getAllByRole('img', { name: 'Ticked by Jia' })).toHaveLength(2)
  fireEvent.click(theirs)
  await waitFor(() => expect(theirs).toBeEnabled())
  expect(perform).toHaveBeenCalledWith({ kind: 'tickChecklist', id: 'tickets', ticked: true })
  fireEvent.click(mark)
  await waitFor(() => expect(mark).toBeEnabled())
  expect(perform).toHaveBeenCalledWith({ kind: 'tickChecklist', id: 'pack', ticked: true })
  fireEvent.click(list.getByRole('button', { name: 'Untick: Book rooms', pressed: true }))
  await waitFor(() => expect(perform).toHaveBeenCalledWith({ kind: 'tickChecklist', id: 'rooms', ticked: false }))
})

test('adds, edits, and removes checklist entries directly in the management view', async () => {
  const perform = setup('en', true)
  const list = within(screen.getByRole('region', { name: 'Checklist' }))
  fireEvent.click(list.getByRole('button', { name: 'Add checklist item' }))
  fireEvent.change(list.getByRole('textbox', { name: 'Checklist item' }), { target: { value: '  Bring a charger  ' } })
  fireEvent.click(list.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(list.queryByRole('textbox')).not.toBeInTheDocument())
  expect(perform).toHaveBeenCalledWith({ kind: 'saveChecklist', text: 'Bring a charger' })
  fireEvent.click(list.getByRole('button', { name: 'Edit: Pack' }))
  expect(list.getByRole('textbox', { name: 'Checklist item' })).toHaveValue('Pack')
  fireEvent.change(list.getByRole('textbox', { name: 'Checklist item' }), { target: { value: 'Pack coats' } })
  fireEvent.click(list.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(list.queryByRole('textbox')).not.toBeInTheDocument())
  expect(perform).toHaveBeenCalledWith({ kind: 'saveChecklist', id: 'pack', text: 'Pack coats' })
  fireEvent.click(list.getByRole('button', { name: 'Delete: Pack' }))
  await waitFor(() => expect(perform).toHaveBeenCalledWith({ kind: 'removeChecklist', id: 'pack' }))
})

test('keeps estimates separate by currency and manages budget without a vote', async () => {
  const perform = setup('en', true)
  const list = within(screen.getByRole('region', { name: 'Estimated budget' }))
  const total = list.getByRole('status', { name: 'Total' })
  expect(total).toHaveTextContent('EUR 5.30')
  expect(total).toHaveTextContent('USD 4.05')
  expect(list.queryByRole('button', { name: /add|delete/i })).not.toBeInTheDocument()
  fireEvent.click(list.getByRole('button', { name: 'Edit: Plane' }))
  expect(list.getByRole('combobox', { name: 'Category' })).toHaveValue('flight')
  fireEvent.change(list.getByRole('spinbutton', { name: 'Amount' }), { target: { value: '15.25' } })
  fireEvent.click(list.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(list.queryByRole('spinbutton')).not.toBeInTheDocument())
  expect(perform).toHaveBeenCalledWith({
    kind: 'saveBudget', id: 'flight', entry: { title: 'Plane', category: 'flight', amount: 15.25, currency: 'EUR' },
  })
  expect(perform).toHaveBeenCalledTimes(1)
})

test('deletes a manual budget entry from its edit form', async () => {
  const perform = setup('en', true)
  const list = within(screen.getByRole('region', { name: 'Estimated budget' }))
  fireEvent.click(list.getByRole('button', { name: 'Edit: Lunch' }))
  fireEvent.click(list.getByRole('button', { name: 'Delete' }))
  await waitFor(() => expect(list.queryByRole('spinbutton')).not.toBeInTheDocument())
  expect(perform).toHaveBeenCalledWith({ kind: 'removeBudget', id: 'meal' })
})

test('hides the add row on a read-only trip page', () => {
  localStorage.setItem('tripmate-language', 'en')
  render(<LanguageProvider><DirectTripLists snapshot={snapshot} perform={vi.fn()} readOnly /></LanguageProvider>)
  expect(screen.queryByRole('button', { name: /Add checklist item/ })).not.toBeInTheDocument()
})

test('stops counting a due reminder once the viewer has ticked the item', () => {
  const due = '2000-01-01T12:00:00Z'
  const data = { ...snapshot, reminders: [
    { checklist_item_id: 'pack', owner_member_id: 'jia', audience: 'all' as const, remind_at: due },
    { checklist_item_id: 'rooms', owner_member_id: 'jia', audience: 'all' as const, remind_at: due },
  ] }
  expect(dueReminders(data, Date.now()).map(row => row.checklist_item_id)).toEqual(['pack'])
})

test('uses Chinese copy by default without replacing the member text', () => {
  setup('zh', true)
  const list = within(screen.getByRole('region', { name: '旅行待办' }))
  expect(list.getByRole('button', { name: '添加待办' })).toBeVisible()
  expect(list.getByText('Pack')).toBeVisible()
  expect(screen.getByRole('region', { name: '预算清单' })).toBeVisible()
})

test('recomputes live totals while keeping adopted budget notes out of direct estimates', () => {
  localStorage.setItem('tripmate-language', 'en')
  const note: DiscussionSnapshot['items'][number] = {
    id: 'note-1', type: 'budget_note', title: 'Allow for city tax', body: 'Estimate only',
    day_date: null, time: null, cost_estimate: 16, currency: 'EUR', meta: {},
  }
  const perform = vi.fn<(action: DiscussionAction) => Promise<boolean>>().mockResolvedValue(true)
  const draw = (data: DiscussionSnapshot) =>
    <LanguageProvider><DirectTripLists snapshot={data} perform={perform} /></LanguageProvider>
  const { rerender } = render(draw({ ...snapshot, items: [note] }))
  const list = within(screen.getByRole('region', { name: 'Estimated budget' }))
  const total = list.getByRole('status', { name: 'Total' })
  expect(list.getByText('Allow for city tax')).toBeVisible()
  expect(list.getByText('EUR 16.00')).toBeVisible()
  expect(total).toHaveTextContent('EUR 5.30')
  expect(total).not.toHaveTextContent('EUR 16.00')
  rerender(draw({ ...snapshot, items: [note], budget: [...snapshot.budget, {
    id: 'new', title: 'Museum', category: 'play', amount: 7.25, currency: 'EUR',
  }] }))
  expect(total).toHaveTextContent('EUR 12.55')
  expect(total).toHaveTextContent('USD 4.05')
})

test('budgets approved and direct arrangements once, excluding pending and rejected estimates', () => {
  localStorage.setItem('tripmate-language', 'en')
  const now = Date.UTC(2026, 11, 3)
  const entry = { type: 'place', title: 'Museum for everyone', day_date: '2026-12-15', arrangement: true,
    simple_proposal: true, cost_estimate: 7.25, currency: 'EUR', as_proposal: true } as const
  let data = applyDemoDiscussion(snapshot, { kind: 'add', entry }, now, 'museum')
  data = applyDemoDiscussion(data, { kind: 'add', entry: { ...entry, title: 'Rejected show' } }, now, 'rejected')
  data = applyDemoDiscussion(data, { kind: 'vote', proposalId: 'rejected', choice: 'reject' }, now)
  data = applyDemoDiscussion(data, { kind: 'add', entry: { ...entry, title: 'Direct ride', as_proposal: false, cost_estimate: 1, currency: 'USD' } }, now, 'ride')
  data = applyDemoDiscussion(data, { kind: 'add', entry: { ...entry, title: 'Free concert', as_proposal: false, cost_estimate: 0, currency: 'EUR' } }, now, 'free')
  data = applyDemoDiscussion(data, { kind: 'add', entry: { ...entry, title: 'Coffee without currency', as_proposal: false, cost_estimate: 12.5, currency: null } }, now, 'coffee')
  data = applyDemoDiscussion(data, { kind: 'add', entry: { ...entry, title: 'No price listed', as_proposal: false, cost_estimate: null } }, now, 'unpriced')
  const perform = vi.fn<(action: DiscussionAction) => Promise<boolean>>().mockResolvedValue(true)
  const draw = (value: DiscussionSnapshot) => <LanguageProvider><DirectTripLists snapshot={value} perform={perform} manage /></LanguageProvider>
  const { rerender } = render(draw(data))
  const list = within(screen.getByRole('region', { name: 'Estimated budget' }))
  const total = list.getByRole('status', { name: 'Total' })
  expect(list.queryByText('Museum for everyone')).not.toBeInTheDocument()
  expect(list.queryByText('Rejected show')).not.toBeInTheDocument()
  expect(list.queryByText('No price listed')).not.toBeInTheDocument()
  expect(list.getByText('Direct ride')).toBeVisible()
  expect(list.getByText(/EUR\s+0\.00/)).toBeVisible()
  expect(list.getByText(/12\.5.*No currency set; not included in totals/)).toBeVisible()
  expect(total).toHaveTextContent('EUR 5.30')
  expect(total).toHaveTextContent('USD 5.05')

  data = applyDemoDiscussion(data, { kind: 'vote', proposalId: 'museum', choice: 'adopt' }, now)
  rerender(draw(data))
  expect(list.queryByText('Museum for everyone')).not.toBeInTheDocument()
  data = applyDemoDiscussion({ ...data, memberId: 'jia' }, { kind: 'vote', proposalId: 'museum', choice: 'adopt' }, now)
  rerender(draw(data))
  rerender(draw(data))
  expect(list.getAllByText('Museum for everyone')).toHaveLength(1)
  expect(list.getByText('Museum for everyone')).toBeVisible()
  expect(list.queryByRole('button', { name: /Museum for everyone|Direct ride/ })).not.toBeInTheDocument()
  expect(total).toHaveTextContent('EUR 12.55')
  expect(total).toHaveTextContent('USD 5.05')
  expect(data.budget).toEqual(snapshot.budget)
  expect(perform).not.toHaveBeenCalled()
})


test('shows only the requested notebook section and explains where new estimates come from', () => {
  setup('zh', true, { ...snapshot, budget: [] }, 'budget')
  expect(screen.queryByRole('region', { name: '旅行待办' })).not.toBeInTheDocument()
  const list = within(screen.getByRole('region', { name: '预算清单' }))
  expect(list.queryByRole('button')).not.toBeInTheDocument()
  expect(list.getByText(/新增安排填写费用后/)).toBeVisible()
})

test('shows due group and personal reminders, but not another member’s private reminder', () => {
  const due = '2000-01-01T12:00:00Z'
  setup('en', false, { ...snapshot, reminders: [
    { checklist_item_id: 'pack', owner_member_id: 'jia', audience: 'all', remind_at: due },
    { checklist_item_id: 'tickets', owner_member_id: 'ming', audience: 'self', remind_at: due },
    { checklist_item_id: 'rooms', owner_member_id: 'jia', audience: 'self', remind_at: due },
  ] }, 'checklist')
  const list = within(screen.getByRole('region', { name: 'Checklist' }))
  expect(list.getAllByRole('status')).toHaveLength(2)
  expect(within(list.getByText('Pack').closest('li')!).getByRole('status')).toHaveTextContent('Everyone in the group')
  expect(within(list.getByText('Get tickets').closest('li')!).getByRole('status')).toHaveTextContent('Only me')
  expect(within(list.getByText('Book rooms').closest('li')!).queryByRole('status')).not.toBeInTheDocument()
  expect(list.queryByRole('button', { name: /reminder/i })).not.toBeInTheDocument()
})

test('can schedule a group reminder, defaults a personal reminder, and only clears one’s own settings', async () => {
  const perform = setup('en', true, { ...snapshot, reminders: [
    { checklist_item_id: 'pack', owner_member_id: 'jia', audience: 'all', remind_at: '2099-01-01T00:00:00Z' },
    { checklist_item_id: 'tickets', owner_member_id: 'ming', audience: 'self', remind_at: '2099-01-01T00:00:00Z' },
  ] }, 'checklist')
  expect(screen.getByText(/No push notifications/)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Set reminder: Pack' }))
  expect(screen.queryByRole('button', { name: 'Remove reminder' })).not.toBeInTheDocument()
  expect(screen.getByRole('combobox', { name: 'Remind' })).toHaveValue('self')
  const time = '2099-04-03T21:30'
  fireEvent.change(screen.getByLabelText(/Reminder time/), { target: { value: time } })
  fireEvent.change(screen.getByRole('combobox', { name: 'Remind' }), { target: { value: 'all' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(screen.queryByLabelText(/Reminder time/)).not.toBeInTheDocument())
  expect(perform).toHaveBeenCalledWith({ kind: 'setReminder', id: 'pack', remindAt: new Date(time).toISOString(), audience: 'all' })
  fireEvent.click(screen.getByRole('button', { name: 'Edit reminder: Get tickets' }))
  expect(screen.getByRole('combobox', { name: 'Remind' })).toHaveValue('self')
  fireEvent.click(screen.getByRole('button', { name: 'Remove reminder' }))
  await waitFor(() => expect(perform).toHaveBeenLastCalledWith({
    kind: 'setReminder', id: 'tickets', remindAt: null, audience: 'self',
  }))
})


test('announces a reminder when its time arrives while viewing the checklist', () => {
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date('2026-12-05T08:00:00Z'))
    setup('en', false, { ...snapshot, reminders: [
      { checklist_item_id: 'pack', owner_member_id: 'ming', audience: 'self', remind_at: '2026-12-05T08:00:10Z' },
    ] }, 'checklist')
    expect(screen.getByText('Reminder scheduled')).toBeVisible()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    act(() => vi.advanceTimersByTime(10_001))
    expect(screen.getByRole('status')).toHaveTextContent('Checklist reminder due')
  } finally {
    vi.useRealTimers()
  }
})

test('chooses several group members and requires at least one before saving', async () => {
  const perform = setup('en', true, { ...snapshot, reminders: [], members: [
    ...snapshot.members, { id: 'ro', display_name: 'Ro' },
  ] }, 'checklist')
  fireEvent.click(screen.getByRole('button', { name: 'Set reminder: Pack' }))
  const time = '2099-04-03T21:30'
  fireEvent.change(screen.getByLabelText(/Reminder time/), { target: { value: time } })
  fireEvent.change(screen.getByRole('combobox', { name: 'Remind' }), { target: { value: 'members' } })
  const recipients = within(screen.getByRole('group', { name: 'Choose members to remind' }))
  expect(recipients.getAllByRole('checkbox')).toHaveLength(3)
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Choose at least one member.')
  expect(perform).not.toHaveBeenCalled()
  fireEvent.click(recipients.getByRole('checkbox', { name: 'Jia' }))
  fireEvent.click(recipients.getByRole('checkbox', { name: 'Ro' }))
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(screen.queryByLabelText(/Reminder time/)).not.toBeInTheDocument())
  expect(perform).toHaveBeenCalledWith({
    kind: 'setReminder', id: 'pack', remindAt: new Date(time).toISOString(), audience: 'members', memberIds: ['jia', 'ro'],
  })
})

test.each([false, true])('only alerts recipients; a managing author can see the schedule (manage=%s)', manage => {
  const due = '2000-01-01T12:00:00Z'
  setup('en', manage, { ...snapshot, reminders: [
    { checklist_item_id: 'pack', owner_member_id: 'ming', audience: 'members', recipient_member_ids: ['jia'], remind_at: due },
    { checklist_item_id: 'tickets', owner_member_id: 'jia', audience: 'members', recipient_member_ids: ['ming'], remind_at: due },
    { checklist_item_id: 'rooms', owner_member_id: 'jia', audience: 'members', recipient_member_ids: ['ro'], remind_at: due },
  ] }, 'checklist')
  expect(screen.getAllByRole('status')).toHaveLength(1)
  const authorRow = within(screen.getByText('Pack').closest('li')!)
  expect(authorRow.queryByRole('status')).not.toBeInTheDocument()
  if (manage) expect(authorRow.getByText('Reminder time passed')).toBeVisible()
  else expect(authorRow.queryByText('Reminder time passed')).not.toBeInTheDocument()
  expect(within(screen.getByText('Get tickets').closest('li')!).getByRole('status')).toHaveTextContent('Specific members: Ming')
  expect(within(screen.getByText('Book rooms').closest('li')!).queryByRole('status')).not.toBeInTheDocument()
})

// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { LanguageProvider } from '../i18n/Language'
import { DirectTripLists } from './DirectTripLists'
import type { DiscussionAction, DiscussionSnapshot } from './phase4'

const snapshot: DiscussionSnapshot = {
  memberId: 'ming',
  members: [{ id: 'ming', display_name: 'Ming' }, { id: 'jia', display_name: 'Jia' }],
  proposals: [], votes: [], comments: [], items: [],
  checklist: [
    { id: 'pack', text: 'Pack', created_by: 'jia', ticked_by: null, ticked_at: null },
    { id: 'tickets', text: 'Get tickets', created_by: 'ming', ticked_by: 'jia', ticked_at: '2026-12-03T00:00:00Z' },
    { id: 'rooms', text: 'Book rooms', created_by: 'jia', ticked_by: 'ming', ticked_at: '2026-12-03T00:00:00Z' },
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

function setup(language: 'zh' | 'en' = 'en') {
  localStorage.setItem('tripmate-language', language)
  const perform = vi.fn<(action: DiscussionAction) => Promise<boolean>>().mockResolvedValue(true)
  render(<LanguageProvider><DirectTripLists snapshot={snapshot} perform={perform} /></LanguageProvider>)
  return perform
}

test('shows a ticker avatar and only lets the current ticker undo their tick', async () => {
  const perform = setup()
  const list = within(screen.getByRole('region', { name: 'Checklist' }))
  const mark = list.getByRole('button', { name: 'Tick: Pack', pressed: false })
  const theirs = list.getByRole('button', { name: 'Ticked by Jia: Get tickets', pressed: true })
  expect(theirs).toBeDisabled()
  expect(within(theirs).getByText('J')).toBeVisible()
  fireEvent.click(theirs)
  expect(perform).not.toHaveBeenCalled()
  fireEvent.click(mark)
  await waitFor(() => expect(mark).toBeEnabled())
  expect(perform).toHaveBeenCalledWith({ kind: 'tickChecklist', id: 'pack', ticked: true })
  fireEvent.click(list.getByRole('button', { name: 'Untick: Book rooms', pressed: true }))
  await waitFor(() => expect(perform).toHaveBeenCalledWith({ kind: 'tickChecklist', id: 'rooms', ticked: false }))
})

test('adds, edits, and removes checklist entries directly', async () => {
  const perform = setup()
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

test('keeps estimated budget totals separate by currency and writes budget without a vote', async () => {
  const perform = setup()
  const list = within(screen.getByRole('region', { name: 'Estimated budget' }))
  const total = list.getByRole('status', { name: 'Total' })
  expect(total).toHaveTextContent('EUR 5.30')
  expect(total).toHaveTextContent('USD 4.05')
  fireEvent.click(list.getByRole('button', { name: 'Add budget entry' }))
  fireEvent.change(list.getByRole('textbox', { name: 'Entry name' }), { target: { value: 'Hotel' } })
  fireEvent.change(list.getByRole('combobox', { name: 'Category' }), { target: { value: 'stay' } })
  fireEvent.change(list.getByRole('spinbutton', { name: 'Amount' }), { target: { value: '39.25' } })
  fireEvent.change(list.getByRole('textbox', { name: 'Currency code' }), { target: { value: 'eur' } })
  fireEvent.click(list.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(list.queryByRole('spinbutton')).not.toBeInTheDocument())
  expect(perform).toHaveBeenCalledWith({
    kind: 'saveBudget', entry: { title: 'Hotel', category: 'stay', amount: 39.25, currency: 'EUR' },
  })
  fireEvent.click(list.getByRole('button', { name: 'Edit: Plane' }))
  expect(list.getByRole('combobox', { name: 'Category' })).toHaveValue('flight')
  fireEvent.change(list.getByRole('spinbutton', { name: 'Amount' }), { target: { value: '15.25' } })
  fireEvent.click(list.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(list.queryByRole('spinbutton')).not.toBeInTheDocument())
  expect(perform).toHaveBeenCalledWith({
    kind: 'saveBudget', id: 'flight', entry: { title: 'Plane', category: 'flight', amount: 15.25, currency: 'EUR' },
  })
  fireEvent.click(list.getByRole('button', { name: 'Delete: Plane' }))
  await waitFor(() => expect(perform).toHaveBeenCalledWith({ kind: 'removeBudget', id: 'flight' }))
})

test('uses Chinese copy by default without replacing the member text', () => {
  setup('zh')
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

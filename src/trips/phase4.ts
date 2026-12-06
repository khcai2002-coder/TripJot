import type { Item } from './api'

export const proposalTypes = ['stay', 'transport', 'see', 'eat', 'book', 'place', 'timeline', 'budget_note'] as const
export const budgetKinds = ['flight', 'stay', 'food', 'play', 'other'] as const
export type ProposalType = typeof proposalTypes[number]
export type BudgetKind = typeof budgetKinds[number]
export type DiscussionVoteChoice = 'adopt' | 'reject'
export type ProposalStatus = 'open' | 'adopted' | 'rejected'
export type DiscussionMember = { id: string; display_name: string }
export type ProposalEntry = {
  type: ProposalType
  title: string
  body?: string | null
  day_date?: string | null
  time?: string | null
  cost_estimate?: number | null
  currency?: string | null
  as_proposal: boolean
  lat?: number | null
  lng?: number | null
  simple_proposal?: boolean
  arrangement?: boolean
  location_name?: string | null
  place_label?: string | null
  sort_order?: number | null
}
export type DiscussionProposal = Omit<Required<ProposalEntry>, 'as_proposal' | 'lat' | 'lng' | 'place_label' | 'sort_order' | 'location_name' | 'simple_proposal' | 'arrangement'> & Pick<ProposalEntry, 'lat' | 'lng' | 'place_label' | 'sort_order' | 'location_name' | 'simple_proposal' | 'arrangement'> & {
  id: string; created_by: string; created_at: string; deadline_at: string; status: ProposalStatus; as_proposal: boolean
}
export type DiscussionVote = { proposal_id: string; member_id: string; choice: DiscussionVoteChoice }
export type DiscussionComment = { id: string; proposal_id: string; member_id: string; body: string; created_at: string }
export type ChecklistItem = { id: string; text: string; created_by: string; ticked_by: string | null; ticked_at: string | null; ticked_members?: string[] }
export type ReminderAudience = 'all' | 'self' | 'members'
export type ChecklistReminder = {
  checklist_item_id: string; owner_member_id: string; audience: ReminderAudience; remind_at: string; recipient_member_ids?: string[]
}
export type BudgetEntry = { title: string; category: BudgetKind; amount: number; currency: string }
export type BudgetItem = BudgetEntry & { id: string }
export type Phase4Item = Omit<Item, 'type'> & { type: ProposalType | 'budget'; time: string | null } & Pick<ProposalEntry, 'lat' | 'lng' | 'place_label' | 'sort_order' | 'location_name' | 'simple_proposal' | 'arrangement'>
export type DiscussionData = {
  proposals: DiscussionProposal[]; votes: DiscussionVote[]; comments: DiscussionComment[]
  checklist: ChecklistItem[]; reminders?: ChecklistReminder[]; budget: BudgetItem[]; items: Phase4Item[]
}
export type DiscussionSnapshot = DiscussionData & { memberId: string; members: DiscussionMember[] }
export type DiscussionAction =
  | { kind: 'add'; entry: ProposalEntry; files?: readonly File[] }
  | { kind: 'vote'; proposalId: string; choice: DiscussionVoteChoice }
  | { kind: 'comment'; proposalId: string; body: string }
  | { kind: 'removeComment'; commentId: string }
  | { kind: 'saveChecklist'; id?: string; text: string }
  | { kind: 'removeChecklist'; id: string }
  | { kind: 'tickChecklist'; id: string; ticked: boolean }
  | { kind: 'setReminder'; id: string; remindAt: string | null; audience: ReminderAudience; memberIds?: string[] }
  | { kind: 'saveBudget'; id?: string; entry: BudgetEntry }
  | { kind: 'removeBudget'; id: string }
  | { kind: 'cancelProposal'; proposalId: string }

export type DiscussionController = {
  snapshot: DiscussionSnapshot
  perform: (action: DiscussionAction) => Promise<boolean>
}

export function isTimelineItem(item: Phase4Item): boolean {
  return item.type === 'timeline' || item.arrangement === true
}

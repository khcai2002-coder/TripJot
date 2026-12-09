import type { ChecklistReminder, DiscussionProposal, DiscussionVote, ProposalStatus } from './phase4'

export const INVITE_CODE_PATTERN = /^[a-f0-9]{32}$/
export const VALID_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/
export const MAX_LIST_SIZE = 50

export function isValidInviteCode(code: string): boolean {
  return INVITE_CODE_PATTERN.test(code.trim().toLowerCase())
}

export function generateInviteCode(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Evaluates TripMate's strict-majority discussion proposal voting rules.
 * Decisions count all members in the group, including members who have not voted.
 * - Strictly more than half adopt => 'adopted'
 * - At least half reject (making strict majority impossible) => 'rejected'
 * - Once the 24-hour deadline passes => 'adopted' if strict majority adopted, else 'rejected'
 */
export function evaluateProposalOutcome(
  proposal: Pick<DiscussionProposal, 'id' | 'status' | 'deadline_at'>,
  votes: readonly DiscussionVote[],
  memberCount: number,
  nowMs: number = Date.now(),
): ProposalStatus {
  if (proposal.status !== 'open') return proposal.status
  const count = Math.max(1, memberCount)
  let adopt = 0
  let reject = 0
  for (const vote of votes) {
    if (vote.proposal_id !== proposal.id) continue
    if (vote.choice === 'adopt') adopt += 1
    else if (vote.choice === 'reject') reject += 1
  }
  const strictMajority = Math.floor(count / 2) + 1
  if (adopt >= strictMajority) return 'adopted'
  const remaining = Math.max(0, count - adopt - reject)
  if (adopt + remaining < strictMajority) return 'rejected'
  const deadlineMs = Date.parse(proposal.deadline_at)
  if (Number.isFinite(deadlineMs) && nowMs >= deadlineMs) {
    return adopt >= strictMajority ? 'adopted' : 'rejected'
  }
  return 'open'
}

export function togglePersonalTick(
  currentMembers: readonly string[],
  memberId: string,
  ticked: boolean,
): string[] {
  const deduped = currentMembers.filter(id => id !== memberId)
  if (!ticked) return deduped.slice(0, MAX_LIST_SIZE)
  return [...deduped, memberId].slice(0, MAX_LIST_SIZE)
}

export function isReminderVisibleTo(reminder: ChecklistReminder, memberId: string): boolean {
  if (reminder.owner_member_id === memberId) return true
  if (reminder.audience === 'all') return true
  if (reminder.audience === 'members') {
    return Boolean(reminder.recipient_member_ids?.includes(memberId))
  }
  return false
}

export function normalizeCurrency(raw: string | null | undefined): string | null {
  const cleaned = raw?.trim().toUpperCase() ?? ''
  return /^[A-Z]{3}$/.test(cleaned) ? cleaned : null
}

export function truncate(value: string | null | undefined, max: number): string | null {
  const trimmed = value?.trim()
  if (!trimmed) return null
  return trimmed.slice(0, max)
}

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  evaluateProposalOutcome,
  generateInviteCode,
  isReminderVisibleTo,
  isValidInviteCode,
  normalizeCurrency,
  togglePersonalTick,
} from './src/trips/firebaseLogic'

test('generateInviteCode produces valid 32-character hex codes', () => {
  const code = generateInviteCode()
  assert.equal(code.length, 32)
  assert.equal(isValidInviteCode(code), true)
  assert.equal(isValidInviteCode('not-a-valid-code'), false)
})

test('evaluateProposalOutcome adopts on strict majority and rejects when impossible', () => {
  const proposal = { id: 'p1', status: 'open' as const, deadline_at: '2099-01-01T00:00:00.000Z' }
  const now = Date.parse('2026-12-09T00:00:00.000Z')

  assert.equal(
    evaluateProposalOutcome(proposal, [{ proposal_id: 'p1', member_id: 'u1', choice: 'adopt' }], 1, now),
    'adopted',
  )

  assert.equal(
    evaluateProposalOutcome(
      proposal,
      [
        { proposal_id: 'p1', member_id: 'u1', choice: 'adopt' },
        { proposal_id: 'p1', member_id: 'u2', choice: 'adopt' },
      ],
      4,
      now,
    ),
    'open',
  )

  assert.equal(
    evaluateProposalOutcome(
      proposal,
      [
        { proposal_id: 'p1', member_id: 'u1', choice: 'adopt' },
        { proposal_id: 'p1', member_id: 'u2', choice: 'adopt' },
        { proposal_id: 'p1', member_id: 'u3', choice: 'adopt' },
      ],
      4,
      now,
    ),
    'adopted',
  )

  assert.equal(
    evaluateProposalOutcome(
      proposal,
      [
        { proposal_id: 'p1', member_id: 'u1', choice: 'reject' },
        { proposal_id: 'p1', member_id: 'u2', choice: 'reject' },
      ],
      4,
      now,
    ),
    'rejected',
  )

  const expired = { id: 'p2', status: 'open' as const, deadline_at: '2020-01-01T00:00:00.000Z' }
  assert.equal(
    evaluateProposalOutcome(expired, [{ proposal_id: 'p2', member_id: 'u1', choice: 'adopt' }], 4, now),
    'rejected',
  )
})

test('togglePersonalTick only adds or removes the acting member', () => {
  const afterA = togglePersonalTick(['u2'], 'u1', true)
  assert.deepEqual(afterA, ['u2', 'u1'])
  const afterUntick = togglePersonalTick(afterA, 'u1', false)
  assert.deepEqual(afterUntick, ['u2'])
})

test('isReminderVisibleTo enforces self, members, and all audiences', () => {
  const base = { checklist_item_id: 'c1', owner_member_id: 'u1', remind_at: '2026-12-10T09:00:00Z' }
  assert.equal(isReminderVisibleTo({ ...base, audience: 'self' }, 'u1'), true)
  assert.equal(isReminderVisibleTo({ ...base, audience: 'self' }, 'u2'), false)
  assert.equal(isReminderVisibleTo({ ...base, audience: 'all' }, 'u2'), true)
  assert.equal(isReminderVisibleTo({ ...base, audience: 'members', recipient_member_ids: ['u2'] }, 'u2'), true)
  assert.equal(isReminderVisibleTo({ ...base, audience: 'members', recipient_member_ids: ['u2'] }, 'u3'), false)
})

test('normalizeCurrency validates 3-letter ISO currency codes', () => {
  assert.equal(normalizeCurrency('eur'), 'EUR')
  assert.equal(normalizeCurrency(' USD '), 'USD')
  assert.equal(normalizeCurrency('12'), null)
  assert.equal(normalizeCurrency(''), null)
})

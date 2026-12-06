import { expect, test } from 'vitest'
import { applyDemoDiscussion, evaluateDemoDiscussion, makeDemoDiscussion } from './phase4Demo'
import type { DiscussionSnapshot } from './phase4'
import { isTimelineItem } from './phase4'

const time = Date.UTC(2026, 11, 3, 12)
const first = 'demo-ming'
const seed = () => makeDemoDiscussion('en', time, '2026-12-15', [])
const opened = (v: DiscussionSnapshot) => v.proposals.find(p => p.status === 'open')!.id
const vote = (s: DiscussionSnapshot, proposalId: string, memberId: string, choice: 'adopt' | 'reject', now = time) =>
  applyDemoDiscussion({ ...s, memberId }, { kind: 'vote', proposalId, choice }, now)

test('offline demo uses strict majority and copies an adopted row exactly once', () => {
  let s = seed()
  const id = opened(s)
  s = vote(s, id, first, 'adopt')
  expect(s.proposals.find(p => p.id === id)?.status).toBe('open')
  s = vote(s, id, 'demo-wei', 'adopt')
  expect(s.items.filter(i => i.id === id)).toHaveLength(1)
  const again = evaluateDemoDiscussion(evaluateDemoDiscussion(s, time), time)
  expect(again.items.filter(i => i.id === id)).toHaveLength(1)
  expect(again.proposals.find(p => p.id === id)?.status).toBe('adopted')
})

test('a 2–0 tally in a group of four rejects at the deadline without adopting', () => {
  let s = seed()
  const id = opened(s)
  s = vote(s, id, first, 'adopt')
  const expired = evaluateDemoDiscussion(s, time + 24 * 60 * 60 * 1000)
  expect(expired.proposals.find(p => p.id === id)?.status).toBe('rejected')
  expect(expired.items.filter(i => i.id === id)).toHaveLength(0)
})

test('offline demo timelining is direct unless explicitly proposed', () => {
  const entry = { title: 'Morning market', type: 'timeline' as const, day_date: '2026-12-15', time: '09:30' }
  const direct = applyDemoDiscussion(seed(), { kind: 'add', entry: { ...entry, as_proposal: false } }, time)
  expect(direct.items.some(i => i.title === entry.title)).toBe(true)
  expect(direct.proposals.some(i => i.title === entry.title)).toBe(false)
  const voted = applyDemoDiscussion(direct, { kind: 'add', entry: { ...entry, title: 'Museum', as_proposal: true } }, time)
  expect(voted.items.some(i => i.title === 'Museum')).toBe(false)
  expect(voted.proposals.find(i => i.title === 'Museum')?.status).toBe('open')
})

test('a unified arrangement keeps its time and original place when adopted and joins the same timeline as a direct entry', () => {
  const entry = {
    title: 'Coffee followed by a walk', type: 'place' as const, day_date: '2026-12-15', time: '10:20',
    location_name: '  Lisbon  ', lat: 38.72, lng: -9.14, simple_proposal: true, arrangement: true,
  }
  const direct = applyDemoDiscussion(seed(), { kind: 'add', entry: { ...entry, as_proposal: false } }, time, 'direct')
  expect(direct.proposals.find(p => p.id === 'direct')).toBeUndefined()
  expect(direct.items.find(i => i.id === 'direct')).toMatchObject(entry)
  let voted = applyDemoDiscussion(direct, { kind: 'add', entry: { ...entry, as_proposal: true } }, time, 'voted')
  voted = vote(vote(voted, 'voted', first, 'adopt'), 'voted', 'demo-jia', 'adopt')
  expect(voted.items.filter(i => i.id === 'voted')).toHaveLength(0)
  voted = vote(voted, 'voted', 'demo-wei', 'adopt')
  expect(evaluateDemoDiscussion(voted, time).items.filter(i => i.id === 'voted')).toEqual([expect.objectContaining(entry)])
  const timeline = voted.items.filter(isTimelineItem)
  expect(timeline.map(i => i.id)).toEqual(expect.arrayContaining(['direct', 'voted', 'demo-schedule']))
  expect(timeline.some(i => i.id === 'demo-place-lisbon')).toBe(false)
})

test('offline demo lets only the proposer cancel an open proposal, with its votes and comments', () => {
  const entry = { title: 'Night market', type: 'see' as const, day_date: '2026-12-15', as_proposal: true }
  let s = applyDemoDiscussion(seed(), { kind: 'add', entry }, time, 'mine')
  s = vote(s, 'mine', 'demo-wei', 'adopt')
  s = applyDemoDiscussion(s, { kind: 'comment', proposalId: 'mine', body: 'Yes!' }, time)
  const theirs = opened(seed())
  expect(applyDemoDiscussion({ ...s, memberId: first }, { kind: 'cancelProposal', proposalId: theirs }, time)
    .proposals.some(p => p.id === theirs)).toBe(true)
  expect(applyDemoDiscussion({ ...s, memberId: 'demo-wei' }, { kind: 'cancelProposal', proposalId: 'mine' }, time)
    .proposals.some(p => p.id === 'mine')).toBe(true)
  const cancelled = applyDemoDiscussion({ ...s, memberId: first }, { kind: 'cancelProposal', proposalId: 'mine' }, time)
  expect(cancelled.proposals.some(p => p.id === 'mine')).toBe(false)
  expect(cancelled.votes.some(v => v.proposal_id === 'mine')).toBe(false)
  expect(cancelled.comments.some(c => c.proposal_id === 'mine')).toBe(false)
})

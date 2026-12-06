import type { Item } from './api'
import type { DiscussionAction, DiscussionProposal, DiscussionSnapshot, Phase4Item, ProposalStatus } from './phase4'
import { shiftDate } from './dates'

const ttl = 24 * 60 * 60 * 1000
let sequence = 0

function toItem(proposal: DiscussionProposal): Phase4Item {
  const { id, type, title, body, day_date, time, cost_estimate, currency, lat, lng, place_label, sort_order, location_name, simple_proposal, arrangement } = proposal
  return { id, type, title, body, day_date, time, cost_estimate, currency, ...(type === 'place' ? { lat, lng, location_name, simple_proposal, arrangement, place_label: place_label ?? title, sort_order } : {}), meta: {} }
}

export function makeDemoDiscussion(language: 'zh' | 'en', now: number, start: string, baseline: Item[]): DiscussionSnapshot {
  const tr = (zh: string, en: string) => language === 'zh' ? zh : en
  const seed = (id: string, title: string, status: ProposalStatus): DiscussionProposal => ({
    id, title, status, type: 'see', created_by: 'demo-jia', body: null, day_date: shiftDate(start, 1), time: null,
    cost_estimate: null, currency: null, as_proposal: true,
    created_at: new Date(now - (status === 'open' ? ttl / 8 : ttl * 3)).toISOString(),
    deadline_at: new Date(now + (status === 'open' ? 7 * ttl / 8 : -2 * ttl)).toISOString(),
  })
  const open = seed('demo-open', tr('参观热罗尼莫斯修道院', 'Visit Jerónimos Monastery'), 'open')
  const cruise: DiscussionProposal = {
    ...seed('demo-douro-cruise', tr('乘坐杜罗河游船', 'Take a Douro River cruise'), 'open'),
    type: 'place', simple_proposal: true, arrangement: true, cost_estimate: 28, currency: 'EUR',
    day_date: shiftDate(start, 6), time: '16:00',
    body: tr('葡萄牙旅行资料：', 'Portugal travel information: ') + 'https://www.visitportugal.com/en',
  }
  const adopted = seed('demo-adopted', tr('到河畔散步', 'Take a riverside walk'), 'adopted')
  const rejected = seed('demo-rejected', tr('改成深夜散步', 'Switch to a late-night walk'), 'rejected')
  return {
    memberId: 'demo-ming',
    members: [{ id: 'demo-ming', display_name: tr('小明', 'Ming') }, { id: 'demo-jia', display_name: tr('佳怡', 'Jia') },
      { id: 'demo-wei', display_name: tr('伟杰', 'Wei') }, { id: 'demo-lin', display_name: tr('林莉', 'Lin') }],
    proposals: [open, cruise, adopted, rejected],
    votes: [
      { proposal_id: open.id, member_id: 'demo-jia', choice: 'adopt' },
      ...['demo-jia', 'demo-wei'].map(member_id => ({ proposal_id: cruise.id, member_id, choice: 'adopt' as const })),
      ...['demo-jia', 'demo-ming', 'demo-lin'].map((member_id) => ({
        proposal_id: adopted.id, member_id, choice: 'adopt' as const,
      })),
      ...['demo-jia', 'demo-ming'].map((member_id) => ({ proposal_id: rejected.id, member_id, choice: 'reject' as const })),
    ],
    comments: [{ id: 'demo-comment', proposal_id: open.id, member_id: 'demo-jia',
      body: tr('可以和贝伦塔安排在同一天。', 'We could visit Bélem Tower the same day.'), created_at: open.created_at }],
    checklist: [
      { id: 'demo-pack-passport', text: tr('检查护照', 'Check passports'), created_by: 'demo-ming', ticked_by: null, ticked_at: null, ticked_members: [] },
      { id: 'demo-pack-booking', text: tr('保存住宿确认单', 'Save accommodation confirmation'),
        created_by: 'demo-jia', ticked_by: 'demo-jia', ticked_at: open.created_at, ticked_members: ['demo-jia'] },
    ],
    // One sample reminder that is already due, so the preview shows the in-site reminder bell.
    reminders: [{ checklist_item_id: 'demo-pack-passport', owner_member_id: 'demo-ming', audience: 'all',
      remind_at: new Date(now - 60 * 60 * 1000).toISOString() }],
    budget: [
      { id: 'demo-budget-room', title: tr('住宿估算', 'Accommodation estimate'), category: 'stay', amount: 270, currency: 'EUR' },
      { id: 'demo-budget-food', title: tr('餐费估算', 'Food estimate'), category: 'food', amount: 120, currency: 'EUR' },
    ],
    items: [
      ...baseline.filter(item => item.type !== 'budget').map(item => ({ ...item, time: null })),
      toItem(adopted),
      ...([
        ['lisbon', '里斯本', 'Lisbon', -9.140, 38.722, 0],
        ['belem', '贝伦塔', 'Belém Tower', -9.216, 38.691, 0],
        ['sintra', '辛特拉', 'Sintra', -9.385, 38.797, 1],
        ['cascais', '卡斯凯什', 'Cascais', -9.422, 38.698, 2],
        ['roca', '罗卡角', 'Cabo da Roca', -9.500, 38.780, 2],
        ['obidos', '奥比杜什', 'Óbidos', -9.157, 39.360, 3],
        ['nazare', '纳扎雷', 'Nazaré', -9.070, 39.601, 4],
        ['coimbra', '科英布拉', 'Coimbra', -8.428, 40.205, 5],
        ['porto', '波尔图', 'Porto', -8.611, 41.150, 6],
      ] as const).map(([id, zh, en, lng, lat, offset], sort_order): Phase4Item => ({
        id: 'demo-place-' + id, type: 'place', title: tr(zh, en), place_label: tr(zh, en), lng, lat, sort_order,
        day_date: shiftDate(start, offset), body: null, time: null, cost_estimate: null, currency: null, meta: {},
      })),
      ...([
        ['09:00', '从里斯本出发', 'Depart from Lisbon'],
        ['13:00', '抵达罗卡角', 'Arrive at Cabo da Roca'],
        ['14:30', '逛卡斯凯什海边', 'Explore the Cascais seafront'],
        ['17:30', '返回里斯本', 'Return to Lisbon'],
      ] as const).map(([time, zh, en], i): Phase4Item => ({
        id: 'demo-cascais-time-' + i, type: 'timeline', title: tr(zh, en), time,
        day_date: shiftDate(start, 2), body: null, cost_estimate: null, currency: null, meta: {},
      })),
      { id: 'demo-schedule', type: 'timeline', title: tr('抵达后一起吃晚餐', 'Meet for dinner after arrival'),
        body: null, day_date: start, time: '18:30', cost_estimate: null, currency: null, meta: {} },
    ],
  }
}

export function evaluateDemoDiscussion(snapshot: DiscussionSnapshot, now: number): DiscussionSnapshot {
  let changed = false
  const items = [...snapshot.items]
  const proposals = snapshot.proposals.map(proposal => {
    if (proposal.status !== 'open') return proposal
    const votes = snapshot.votes.filter(vote => vote.proposal_id === proposal.id
      && snapshot.members.some(member => member.id === vote.member_id))
    const count = snapshot.members.length
    const adopt = votes.filter(vote => vote.choice === 'adopt').length
    const reject = votes.length - adopt
    const expired = Date.parse(proposal.deadline_at) <= now
    const status: ProposalStatus = count > 0 && 2 * adopt > count ? 'adopted'
      : expired || (count > 0 && 2 * reject >= count) ? 'rejected' : 'open'
    if (status === 'open') return proposal
    changed = true
    if (status === 'adopted' && !items.some(item => item.id === proposal.id)) items.push(toItem(proposal))
    return { ...proposal, status }
  })
  return changed ? { ...snapshot, proposals, items } : snapshot
}

export function applyDemoDiscussion(snapshot: DiscussionSnapshot, action: DiscussionAction, now: number, stableId?: string): DiscussionSnapshot {
  const latest = evaluateDemoDiscussion(snapshot, now)
  const { memberId } = latest
  const id = stableId ?? `demo-entry-${++sequence}`
  switch (action.kind) {
    case 'add': {
      const entry = action.entry
      const proposal: DiscussionProposal = {
        id, status: 'open', type: entry.type, title: entry.title, body: entry.body ?? null,
        day_date: entry.day_date ?? null, time: entry.time ?? null,
        cost_estimate: entry.cost_estimate ?? null, currency: entry.currency ?? null, as_proposal: entry.as_proposal,
        ...(entry.type === 'place' ? { lat: entry.lat, lng: entry.lng, location_name: entry.location_name, simple_proposal: entry.simple_proposal, arrangement: entry.arrangement, place_label: entry.title, sort_order: now } : {}),
        created_by: memberId, created_at: new Date(now).toISOString(), deadline_at: new Date(now + ttl).toISOString(),
      }
      if ((entry.type === 'timeline' || entry.arrangement) && !entry.as_proposal) return { ...latest, items: [...latest.items, toItem(proposal)] }
      return { ...latest, proposals: [proposal, ...latest.proposals] }
    }
    case 'cancelProposal': {
      const target = latest.proposals.find(entry => entry.id === action.proposalId)
      if (!target || target.status !== 'open' || target.created_by !== memberId) return latest
      return { ...latest,
        proposals: latest.proposals.filter(entry => entry.id !== action.proposalId),
        votes: latest.votes.filter(vote => vote.proposal_id !== action.proposalId),
        comments: latest.comments.filter(entry => entry.proposal_id !== action.proposalId) }
    }
    case 'vote': {
      if (!latest.proposals.some(entry => entry.id === action.proposalId && entry.status === 'open')) return latest
      const votes = latest.votes.filter(vote => !(vote.proposal_id === action.proposalId && vote.member_id === memberId))
      votes.push({ proposal_id: action.proposalId, member_id: memberId, choice: action.choice })
      return evaluateDemoDiscussion({ ...latest, votes }, now)
    }
    case 'comment': return { ...latest, comments: [...latest.comments, {
      id, proposal_id: action.proposalId, member_id: memberId, body: action.body, created_at: new Date(now).toISOString(),
    }] }
    case 'removeComment': return { ...latest, comments: latest.comments.filter(comment =>
      comment.id !== action.commentId || comment.member_id !== memberId) }
    case 'saveChecklist': return { ...latest, checklist: action.id ?
      latest.checklist.map(item => item.id === action.id ? { ...item, text: action.text } : item)
      : [...latest.checklist, { id, text: action.text, created_by: memberId, ticked_by: null, ticked_at: null, ticked_members: [] }] }
    case 'removeChecklist': return { ...latest, checklist: latest.checklist.filter(item => item.id !== action.id),
      reminders: latest.reminders?.filter(reminder => reminder.checklist_item_id !== action.id) }
    case 'setReminder': {
      if (!latest.checklist.some(item => item.id === action.id)) return latest
      const reminders = (latest.reminders ?? []).filter(reminder =>
        reminder.checklist_item_id !== action.id || reminder.owner_member_id !== memberId)
      const recipients = [...new Set(action.memberIds ?? [])]
      if (action.remindAt && action.audience === 'members' && (!recipients.length
        || recipients.some(id => !latest.members.some(member => member.id === id)))) return latest
      if (action.remindAt) reminders.push({
        checklist_item_id: action.id, owner_member_id: memberId, audience: action.audience, remind_at: action.remindAt,
        ...(action.audience === 'members' ? { recipient_member_ids: recipients } : {}),
      })
      return { ...latest, reminders }
    }
    case 'tickChecklist': return { ...latest, checklist: latest.checklist.map(item => {
      if (item.id !== action.id) return item
      const members = item.ticked_members ?? (item.ticked_by ? [item.ticked_by] : [])
      const next = action.ticked ? [...new Set([...members, memberId])] : members.filter(id => id !== memberId)
      return { ...item, ticked_members: next, ticked_by: next[0] ?? null,
        ticked_at: next.length ? item.ticked_at ?? new Date(now).toISOString() : null }
    }) }
    case 'saveBudget': return { ...latest, budget: action.id ?
      latest.budget.map(item => item.id === action.id ? { ...action.entry, id: item.id } : item)
      : [...latest.budget, { ...action.entry, id }] }
    case 'removeBudget': return { ...latest, budget: latest.budget.filter(item => item.id !== action.id) }
  }
}

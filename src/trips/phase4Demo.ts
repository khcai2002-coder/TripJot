import type { Language } from '../i18n/Language'
import type { Item } from './api'
import type { DiscussionAction, DiscussionProposal, DiscussionSnapshot, Phase4Item, ProposalStatus } from './phase4'
import { shiftDate } from './dates'

const ttl = 24 * 60 * 60 * 1000
let sequence = 0

function toItem(proposal: DiscussionProposal): Phase4Item {
  const { id, type, title, body, day_date, time, cost_estimate, currency, lat, lng, place_label, sort_order, location_name, simple_proposal, arrangement } = proposal
  return { id, type, title, body, day_date, time, cost_estimate, currency, ...(type === 'place' ? { lat, lng, location_name, simple_proposal, arrangement, place_label: place_label ?? title, sort_order } : {}), meta: {} }
}

const demoCopy: Record<Language, {
  monastery: string; cruise: string; travelInfo: string; riverWalk: string; lateWalk: string
  members: [string, string, string, string]
  comment: string; passport: string; booking: string; roomBudget: string; foodBudget: string
  places: Record<string, string>
  cascaisTimes: [string, string, string, string]
  dinner: string
}> = {
  zh: {
    monastery: '参观热罗尼莫斯修道院', cruise: '乘坐杜罗河游船', travelInfo: '葡萄牙旅行资料：',
    riverWalk: '到河畔散步', lateWalk: '改成深夜散步',
    members: ['小明', '佳怡', '伟杰', '林莉'],
    comment: '可以和贝伦塔安排在同一天。', passport: '检查护照', booking: '保存住宿确认单',
    roomBudget: '住宿估算', foodBudget: '餐费估算',
    places: { lisbon: '里斯本', belem: '贝伦塔', sintra: '辛特拉', cascais: '卡斯凯什', roca: '罗卡角', obidos: '奥比杜什', nazare: '纳扎雷', coimbra: '科英布拉', porto: '波尔图' },
    cascaisTimes: ['从里斯本出发', '抵达罗卡角', '逛卡斯凯什海边', '返回里斯本'],
    dinner: '抵达后一起吃晚餐',
  },
  'zh-TW': {
    monastery: '參觀熱羅尼莫斯修道院', cruise: '搭乘杜羅河遊船', travelInfo: '葡萄牙旅行資料：',
    riverWalk: '到河畔散步', lateWalk: '改成深夜散步',
    members: ['小明', '佳怡', '偉傑', '林莉'],
    comment: '可以和貝倫塔安排在同一天。', passport: '檢查護照', booking: '保存住宿確認單',
    roomBudget: '住宿估算', foodBudget: '餐費估算',
    places: { lisbon: '里斯本', belem: '貝倫塔', sintra: '辛特拉', cascais: '卡斯凱什', roca: '羅卡角', obidos: '奧比杜什', nazare: '納扎雷', coimbra: '科英布拉', porto: '波爾圖' },
    cascaisTimes: ['從里斯本出發', '抵達羅卡角', '逛卡斯凱什海邊', '返回里斯本'],
    dinner: '抵達後一起吃晚餐',
  },
  en: {
    monastery: 'Visit Jerónimos Monastery', cruise: 'Take a Douro River cruise', travelInfo: 'Portugal travel information: ',
    riverWalk: 'Take a riverside walk', lateWalk: 'Switch to a late-night walk',
    members: ['Ming', 'Jia', 'Wei', 'Lin'],
    comment: 'We could visit Bélem Tower the same day.', passport: 'Check passports', booking: 'Save accommodation confirmation',
    roomBudget: 'Accommodation estimate', foodBudget: 'Food estimate',
    places: { lisbon: 'Lisbon', belem: 'Belém Tower', sintra: 'Sintra', cascais: 'Cascais', roca: 'Cabo da Roca', obidos: 'Óbidos', nazare: 'Nazaré', coimbra: 'Coimbra', porto: 'Porto' },
    cascaisTimes: ['Depart from Lisbon', 'Arrive at Cabo da Roca', 'Explore the Cascais seafront', 'Return to Lisbon'],
    dinner: 'Meet for dinner after arrival',
  },
  ja: {
    monastery: 'ジェロニモス修道院を見学', cruise: 'ドウロ川クルーズに乗る', travelInfo: 'ポルトガル旅行情報：',
    riverWalk: '川沿いを散歩する', lateWalk: '夜の散歩に変更する',
    members: ['ミン', 'ジア', 'ウェイ', 'リン'],
    comment: 'ベレンの塔と同じ日に回れそうです。', passport: 'パスポートを確認', booking: '宿泊予約の確認書を保存',
    roomBudget: '宿泊費の目安', foodBudget: '食費の目安',
    places: { lisbon: 'リスボン', belem: 'ベレンの塔', sintra: 'シントラ', cascais: 'カスカイス', roca: 'ロカ岬', obidos: 'オビドス', nazare: 'ナザレ', coimbra: 'コインブラ', porto: 'ポルト' },
    cascaisTimes: ['リスボンを出発', 'ロカ岬に到着', 'カスカイスの海辺を散策', 'リスボンへ戻る'],
    dinner: '到着後にみんなで夕食',
  },
  ko: {
    monastery: '제로니무스 수도원 방문', cruise: '도우루 강 크루즈 탑승', travelInfo: '포르투갈 여행 정보: ',
    riverWalk: '강변 산책하기', lateWalk: '심야 산책으로 변경',
    members: ['민', '지아', '웨이', '린'],
    comment: '벨렝 탑과 같은 날에 다녀오면 좋겠어요.', passport: '여권 확인하기', booking: '숙소 예약 확인서 저장',
    roomBudget: '숙소 예상 비용', foodBudget: '식비 예상 비용',
    places: { lisbon: '리스본', belem: '벨렝 탑', sintra: '신트라', cascais: '카스카이스', roca: '호카 곶', obidos: '오비두스', nazare: '나자레', coimbra: '코임브라', porto: '포르투' },
    cascaisTimes: ['리스본 출발', '호카 곶 도착', '카스카이스 해변 산책', '리스본 복귀'],
    dinner: '도착 후 함께 저녁 식사',
  },
  ms: {
    monastery: 'Lawati Biara Jerónimos', cruise: 'Naiki pelayaran Sungai Douro', travelInfo: 'Maklumat perjalanan Portugal: ',
    riverWalk: 'Bersiar-siar di tepi sungai', lateWalk: 'Tukar kepada jalan-jalan lewat malam',
    members: ['Ming', 'Jia', 'Wei', 'Lin'],
    comment: 'Kita boleh lawati Menara Belém pada hari yang sama.', passport: 'Semak pasport', booking: 'Simpan pengesahan penginapan',
    roomBudget: 'Anggaran penginapan', foodBudget: 'Anggaran makanan',
    places: { lisbon: 'Lisbon', belem: 'Menara Belém', sintra: 'Sintra', cascais: 'Cascais', roca: 'Cabo da Roca', obidos: 'Óbidos', nazare: 'Nazaré', coimbra: 'Coimbra', porto: 'Porto' },
    cascaisTimes: ['Bertolak dari Lisbon', 'Tiba di Cabo da Roca', 'Terokai tepi laut Cascais', 'Pulang ke Lisbon'],
    dinner: 'Makan malam bersama selepas tiba',
  },
}

export function makeDemoDiscussion(language: Language, now: number, start: string, baseline: Item[]): DiscussionSnapshot {
  const c = demoCopy[language]
  const seed = (id: string, title: string, status: ProposalStatus): DiscussionProposal => ({
    id, title, status, type: 'see', created_by: 'demo-jia', body: null, day_date: shiftDate(start, 1), time: null,
    cost_estimate: null, currency: null, as_proposal: true,
    created_at: new Date(now - (status === 'open' ? ttl / 8 : ttl * 3)).toISOString(),
    deadline_at: new Date(now + (status === 'open' ? 7 * ttl / 8 : -2 * ttl)).toISOString(),
  })
  const open = seed('demo-open', c.monastery, 'open')
  const cruise: DiscussionProposal = {
    ...seed('demo-douro-cruise', c.cruise, 'open'),
    type: 'place', simple_proposal: true, arrangement: true, cost_estimate: 28, currency: 'EUR',
    day_date: shiftDate(start, 6), time: '16:00',
    body: c.travelInfo + 'https://www.visitportugal.com/en',
  }
  const adopted = seed('demo-adopted', c.riverWalk, 'adopted')
  const rejected = seed('demo-rejected', c.lateWalk, 'rejected')
  return {
    memberId: 'demo-ming',
    members: [{ id: 'demo-ming', display_name: c.members[0] }, { id: 'demo-jia', display_name: c.members[1] },
      { id: 'demo-wei', display_name: c.members[2] }, { id: 'demo-lin', display_name: c.members[3] }],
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
      body: c.comment, created_at: open.created_at }],
    checklist: [
      { id: 'demo-pack-passport', text: c.passport, created_by: 'demo-ming', ticked_by: null, ticked_at: null, ticked_members: [] },
      { id: 'demo-pack-booking', text: c.booking,
        created_by: 'demo-jia', ticked_by: 'demo-jia', ticked_at: open.created_at, ticked_members: ['demo-jia'] },
    ],
    // One sample reminder that is already due, so the preview shows the in-site reminder bell.
    reminders: [{ checklist_item_id: 'demo-pack-passport', owner_member_id: 'demo-ming', audience: 'all',
      remind_at: new Date(now - 60 * 60 * 1000).toISOString() }],
    budget: [
      { id: 'demo-budget-room', title: c.roomBudget, category: 'stay', amount: 270, currency: 'EUR' },
      { id: 'demo-budget-food', title: c.foodBudget, category: 'food', amount: 120, currency: 'EUR' },
    ],
    items: [
      ...baseline.filter(item => item.type !== 'budget').map(item => ({ ...item, time: null })),
      toItem(adopted),
      ...([
        ['lisbon', -9.140, 38.722, 0],
        ['belem', -9.216, 38.691, 0],
        ['sintra', -9.385, 38.797, 1],
        ['cascais', -9.422, 38.698, 2],
        ['roca', -9.500, 38.780, 2],
        ['obidos', -9.157, 39.360, 3],
        ['nazare', -9.070, 39.601, 4],
        ['coimbra', -8.428, 40.205, 5],
        ['porto', -8.611, 41.150, 6],
      ] as const).map(([id, lng, lat, offset], sort_order): Phase4Item => ({
        id: 'demo-place-' + id, type: 'place', title: c.places[id], place_label: c.places[id], lng, lat, sort_order,
        day_date: shiftDate(start, offset), body: null, time: null, cost_estimate: null, currency: null, meta: {},
      })),
      ...([
        ['09:00', 0],
        ['13:00', 1],
        ['14:30', 2],
        ['17:30', 3],
      ] as const).map(([time, i]): Phase4Item => ({
        id: 'demo-cascais-time-' + i, type: 'timeline', title: c.cascaisTimes[i], time,
        day_date: shiftDate(start, 2), body: null, cost_estimate: null, currency: null, meta: {},
      })),
      { id: 'demo-schedule', type: 'timeline', title: c.dinner,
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

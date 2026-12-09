import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore'
import { auth, db, handleFirestoreError, isFirebaseConfigured, OperationType } from '../firebase'
import { isCountry } from './countries'
import { inclusiveDays, isIsoDate, localDate, maxTripDays } from './dates'
import {
  evaluateProposalOutcome,
  generateInviteCode,
  isReminderVisibleTo,
  isValidInviteCode,
  MAX_LIST_SIZE,
  normalizeCurrency,
  togglePersonalTick,
  truncate,
} from './firebaseLogic'
import type {
  BudgetItem,
  ChecklistItem,
  ChecklistReminder,
  DiscussionAction,
  DiscussionComment,
  DiscussionProposal,
  DiscussionSnapshot,
  DiscussionVote,
  Phase4Item,
  ProposalEntry,
} from './phase4'
import { deleteDrivePhoto, downloadDrivePhoto, resolveDrivePhotoUrl, uploadPhotoToDrive } from './photos/googleDrive'
import type { PhotoDraft, PhotoGroup, PhotoRecord, PhotoUploadProgress, PhotoView } from './photos/photoTypes'
import { photoError, uploadDayPhotos } from './photos/photoUpload'
import { completedTrips } from './tripHistory'

export function isConfigured(): boolean {
  return isFirebaseConfigured()
}

export const choices = ['yes', 'maybe', 'no'] as const
export type Choice = (typeof choices)[number]

export type Group = {
  id: string
  title: string
  invite_code: string
  creator_member_id: string | null
  status: 'planning' | 'confirmed'
  confirmed_proposal_id: string | null
  confirmed_at: string | null
  confirmed_country?: string | null
  confirmed_start?: string | null
  confirmed_end?: string | null
}

type Member = { id: string; display_name: string }

type ProposalFields = {
  destination: string
  country_code: string
  start_date: string
  end_date: string
  budget_estimate: string
  note: string
}

type Proposal = {
  id: string
  destination: string | null
  country_code: string | null
  rough_dates: string | null
  start_date: string | null
  end_date: string | null
  budget_estimate: string | null
  note: string | null
  item_type?: string | null
}

export const itemTypes = ['stay', 'transport', 'budget', 'see', 'eat', 'book'] as const
export type ItemType = typeof itemTypes[number]

export type Item = {
  id: string
  type: ItemType
  title: string
  body: string | null
  day_date: string | null
  cost_estimate: number | null
  currency: string | null
  meta: Partial<Record<'flight' | 'seat' | 'gate', string> & { category: string }>
}

export type Vote = { proposal_id: string; member_id: string; choice: Choice }

type JoinResult =
  | { status: 'joined'; groupId: string }
  | { status: 'duplicate'; memberId: string; displayName: string }
  | { status: 'invalid_invite' | 'invalid_name' | 'reclaim_unavailable' }

function requireUser() {
  const user = auth.currentUser
  if (!user) throw new Error('Sign in with Google to continue')
  return user
}

export async function ensureSession(): Promise<void> {
  requireUser()
}

function isoFromField(value: unknown, fallback = new Date().toISOString()): string {
  if (typeof value === 'string' && value.length > 0) return value
  if (value && typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString()
  }
  return fallback
}

function mapGroup(data: DocumentData): Group {
  return {
    id: String(data.id),
    title: String(data.title),
    invite_code: String(data.invite_code),
    creator_member_id: typeof data.creator_member_id === 'string' ? data.creator_member_id : null,
    status: data.status === 'confirmed' ? 'confirmed' : 'planning',
    confirmed_proposal_id: typeof data.confirmed_proposal_id === 'string' ? data.confirmed_proposal_id : null,
    confirmed_at: typeof data.confirmed_at === 'string' ? data.confirmed_at : null,
    confirmed_country: typeof data.confirmed_country === 'string' ? data.confirmed_country : null,
    confirmed_start: typeof data.confirmed_start === 'string' ? data.confirmed_start : null,
    confirmed_end: typeof data.confirmed_end === 'string' ? data.confirmed_end : null,
  }
}

function mapDiscussionProposal(data: DocumentData): DiscussionProposal {
  return {
    id: String(data.id),
    type: data.type,
    title: String(data.title),
    body: typeof data.body === 'string' ? data.body : null,
    day_date: typeof data.day_date === 'string' ? data.day_date : null,
    time: typeof data.time === 'string' ? data.time : null,
    cost_estimate: typeof data.cost_estimate === 'number' ? data.cost_estimate : null,
    currency: typeof data.currency === 'string' ? data.currency : null,
    as_proposal: Boolean(data.as_proposal),
    lat: typeof data.lat === 'number' ? data.lat : null,
    lng: typeof data.lng === 'number' ? data.lng : null,
    simple_proposal: typeof data.simple_proposal === 'boolean' ? data.simple_proposal : undefined,
    arrangement: typeof data.arrangement === 'boolean' ? data.arrangement : undefined,
    location_name: typeof data.location_name === 'string' ? data.location_name : null,
    place_label: typeof data.place_label === 'string' ? data.place_label : null,
    sort_order: typeof data.sort_order === 'number' ? data.sort_order : null,
    created_by: String(data.created_by),
    created_at: isoFromField(data.created_at),
    deadline_at: isoFromField(data.deadline_at),
    status: data.status === 'adopted' || data.status === 'rejected' ? data.status : 'open',
  }
}

function mapItineraryItem(data: DocumentData): Phase4Item {
  return {
    id: String(data.id),
    type: data.type,
    title: String(data.title),
    body: typeof data.body === 'string' ? data.body : null,
    day_date: typeof data.day_date === 'string' ? data.day_date : null,
    time: typeof data.time === 'string' ? data.time : null,
    cost_estimate: typeof data.cost_estimate === 'number' ? data.cost_estimate : null,
    currency: typeof data.currency === 'string' ? data.currency : null,
    meta: {},
    lat: typeof data.lat === 'number' ? data.lat : null,
    lng: typeof data.lng === 'number' ? data.lng : null,
    place_label: typeof data.place_label === 'string' ? data.place_label : null,
    sort_order: typeof data.sort_order === 'number' ? data.sort_order : null,
    location_name: typeof data.location_name === 'string' ? data.location_name : null,
    simple_proposal: typeof data.simple_proposal === 'boolean' ? data.simple_proposal : undefined,
    arrangement: typeof data.arrangement === 'boolean' ? data.arrangement : undefined,
  }
}

async function listUserGroupsFull(): Promise<Group[]> {
  const user = auth.currentUser
  if (!user) return []
  const refsPath = `users/${user.uid}/groupRefs`
  let groupIds: string[] = []
  try {
    const snap = await getDocs(query(collection(db, refsPath), orderBy('joinedAt', 'asc'), limit(50)))
    groupIds = snap.docs.map(d => String(d.data().groupId ?? d.id))
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, refsPath)
  }
  const results = await Promise.all(
    groupIds.map(async groupId => {
      try {
        const snap = await getDoc(doc(db, 'groups', groupId))
        return snap.exists() ? mapGroup(snap.data()) : null
      } catch {
        return null
      }
    }),
  )
  return results.filter((g): g is Group => g !== null)
}

export async function listGroups(): Promise<Pick<Group, 'id' | 'title'>[]> {
  const groups = await listUserGroupsFull()
  return groups.map(({ id, title }) => ({ id, title }))
}

export async function listPastTrips() {
  const groups = await listUserGroupsFull()
  return completedTrips(
    groups.flatMap(g =>
      g.status === 'confirmed' && g.confirmed_country && g.confirmed_start && g.confirmed_end
        ? [{
            id: g.id,
            title: g.title,
            country: g.confirmed_country,
            start: g.confirmed_start,
            end: g.confirmed_end,
            to: '/groups/' + g.id + '/past',
          }]
        : [],
    ),
    localDate(),
  )
}

export async function createGroup(title: string, name: string): Promise<string> {
  const user = requireUser()
  const cleanTitle = title.trim().slice(0, 100)
  const cleanName = name.trim().slice(0, 50)
  if (!cleanTitle) throw new Error('Invalid group title')
  if (!cleanName) throw new Error('Invalid display name')

  const groupId = crypto.randomUUID()
  const inviteCode = generateInviteCode()
  const batch = writeBatch(db)
  const now = serverTimestamp()

  batch.set(doc(db, 'groups', groupId), {
    id: groupId,
    title: cleanTitle,
    invite_code: inviteCode,
    creator_member_id: user.uid,
    status: 'planning',
    confirmed_proposal_id: null,
    confirmed_at: null,
    confirmed_country: null,
    confirmed_start: null,
    confirmed_end: null,
    createdAt: now,
    updatedAt: now,
  })
  batch.set(doc(db, 'groups', groupId, 'members', user.uid), {
    id: user.uid,
    display_name: cleanName,
    invite_code: inviteCode,
    joinedAt: now,
  })
  batch.set(doc(db, 'invites', inviteCode), {
    groupId,
    createdBy: user.uid,
    createdAt: now,
  })
  batch.set(doc(db, 'users', user.uid, 'groupRefs', groupId), {
    groupId,
    title: cleanTitle,
    joinedAt: now,
  })

  try {
    await batch.commit()
    return groupId
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `groups/${groupId}`)
  }
}

export async function renameGroup(groupId: string, newTitle: string): Promise<string> {
  const user = requireUser()
  const cleanTitle = newTitle.trim().slice(0, 100)
  if (!cleanTitle) throw new Error('Invalid group title')
  const groupPath = `groups/${groupId}`
  try {
    const batch = writeBatch(db)
    batch.update(doc(db, 'groups', groupId), {
      title: cleanTitle,
      updatedAt: serverTimestamp(),
    })
    batch.update(doc(db, 'users', user.uid, 'groupRefs', groupId), {
      title: cleanTitle,
    })
    await batch.commit()
    return cleanTitle
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, groupPath)
  }
}

export async function joinGroup(code: string, name: string, _reclaimMemberId?: string): Promise<JoinResult> {
  const user = requireUser()
  const normalizedCode = code.trim().toLowerCase()
  const cleanName = name.trim()
  if (!isValidInviteCode(normalizedCode)) return { status: 'invalid_invite' }
  if (!cleanName || cleanName.length > 50) return { status: 'invalid_name' }

  const invitePath = `invites/${normalizedCode}`
  let inviteData: DocumentData | undefined
  try {
    const inviteSnap = await getDoc(doc(db, 'invites', normalizedCode))
    if (!inviteSnap.exists()) return { status: 'invalid_invite' }
    inviteData = inviteSnap.data()
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, invitePath)
  }

  const groupId = String(inviteData?.groupId ?? '')
  if (!groupId) return { status: 'invalid_invite' }

  const memberRef = doc(db, 'groups', groupId, 'members', user.uid)
  const groupRefRef = doc(db, 'users', user.uid, 'groupRefs', groupId)

  try {
    const existingMember = await getDoc(memberRef)
    if (existingMember.exists()) {
      if (existingMember.data().display_name !== cleanName) {
        await updateDoc(memberRef, { display_name: cleanName })
      }
      const existingRef = await getDoc(groupRefRef)
      if (!existingRef.exists()) {
        const groupSnap = await getDoc(doc(db, 'groups', groupId))
        const title = groupSnap.exists() ? String(groupSnap.data().title) : 'Trip'
        await setDoc(groupRefRef, { groupId, title, joinedAt: serverTimestamp() })
      }
      return { status: 'joined', groupId }
    }

    const batch = writeBatch(db)
    const now = serverTimestamp()
    batch.set(memberRef, {
      id: user.uid,
      display_name: cleanName,
      invite_code: normalizedCode,
      joinedAt: now,
    })
    batch.set(groupRefRef, {
      groupId,
      title: 'Trip',
      joinedAt: now,
    })
    await batch.commit()

    // Sync actual group title into user's private index now that membership exists.
    try {
      const groupSnap = await getDoc(doc(db, 'groups', groupId))
      if (groupSnap.exists()) {
        await updateDoc(groupRefRef, { title: String(groupSnap.data().title) })
      }
    } catch {
      // Non-critical; listGroups always reads live group titles.
    }

    return { status: 'joined', groupId }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `groups/${groupId}/members/${user.uid}`)
  }
}

async function promoteProposalIfAdopted(
  groupId: string,
  proposal: DiscussionProposal,
  outcome: 'adopted' | 'rejected',
  actingUid: string,
) {
  const batch = writeBatch(db)
  const now = serverTimestamp()
  batch.update(doc(db, 'groups', groupId, 'discussionProposals', proposal.id), {
    status: outcome,
    updatedAt: now,
  })

  if (outcome === 'adopted') {
    const itemId = crypto.randomUUID()
    batch.set(doc(db, 'groups', groupId, 'items', itemId), {
      id: itemId,
      type: proposal.type,
      title: proposal.title,
      body: proposal.body ?? null,
      day_date: proposal.day_date ?? null,
      time: proposal.time ?? null,
      cost_estimate: proposal.cost_estimate ?? null,
      currency: proposal.currency ?? null,
      lat: proposal.lat ?? null,
      lng: proposal.lng ?? null,
      place_label: proposal.place_label ?? null,
      sort_order: proposal.sort_order ?? null,
      location_name: proposal.location_name ?? null,
      simple_proposal: proposal.simple_proposal ?? null,
      arrangement: proposal.arrangement ?? null,
      source_proposal_id: proposal.id,
      created_by: proposal.created_by || actingUid,
      createdAt: now,
    })

    // Promote any photos attached to this proposal onto the adopted itinerary item.
    try {
      const photoSnap = await getDocs(
        query(
          collection(db, 'groups', groupId, 'arrangementPhotos'),
          where('proposal_id', '==', proposal.id),
          limit(20),
        ),
      )
      for (const photoDoc of photoSnap.docs) {
        if (!photoDoc.data().item_id) {
          batch.update(photoDoc.ref, { item_id: itemId })
        }
      }
    } catch {
      // Best effort promotion of proposal attachments.
    }
  }

  await batch.commit()
}

async function readVisibleReminders(groupId: string, uid: string): Promise<ChecklistReminder[]> {
  const col = collection(db, 'groups', groupId, 'checklistReminders')
  const [ownSnap, allSnap, sharedSnap] = await Promise.all([
    getDocs(query(col, where('owner_member_id', '==', uid), limit(200))),
    getDocs(query(col, where('audience', '==', 'all'), limit(200))),
    getDocs(query(col, where('audience', '==', 'members'), where('recipient_member_ids', 'array-contains', uid), limit(200))),
  ])
  const map = new Map<string, ChecklistReminder>()
  for (const snap of [ownSnap, allSnap, sharedSnap]) {
    for (const d of snap.docs) {
      const data = d.data()
      const reminder: ChecklistReminder = {
        checklist_item_id: String(data.checklist_item_id),
        owner_member_id: String(data.owner_member_id),
        audience: data.audience,
        remind_at: String(data.remind_at),
        recipient_member_ids: Array.isArray(data.recipient_member_ids) ? data.recipient_member_ids.map(String) : [],
      }
      if (isReminderVisibleTo(reminder, uid)) {
        map.set(d.id, reminder)
      }
    }
  }
  return [...map.values()]
}

async function readDiscussion(groupId: string, memberId: string, members: Member[]): Promise<DiscussionSnapshot> {
  const base = `groups/${groupId}`
  try {
    const [proposalsSnap, votesSnap, commentsSnap, checklistSnap, budgetSnap, itemsSnap, reminders] = await Promise.all([
      getDocs(query(collection(db, base, 'discussionProposals'), orderBy('createdAt', 'desc'), limit(200))),
      getDocs(query(collection(db, base, 'discussionVotes'), limit(500))),
      getDocs(query(collection(db, base, 'discussionComments'), orderBy('createdAt', 'asc'), limit(500))),
      getDocs(query(collection(db, base, 'checklist'), orderBy('createdAt', 'asc'), limit(200))),
      getDocs(query(collection(db, base, 'budget'), orderBy('createdAt', 'asc'), limit(200))),
      getDocs(query(collection(db, base, 'items'), orderBy('createdAt', 'asc'), limit(200))),
      readVisibleReminders(groupId, memberId),
    ])

    let proposals = proposalsSnap.docs.map(d => mapDiscussionProposal(d.data()))
    const votes: DiscussionVote[] = votesSnap.docs.map(d => {
      const data = d.data()
      return {
        proposal_id: String(data.proposal_id),
        member_id: String(data.member_id),
        choice: data.choice === 'reject' ? 'reject' : 'adopt',
      }
    })

    // Evaluate any open proposals that reached majority or passed their 24h deadline.
    const nowMs = Date.now()
    let closedAny = false
    for (const proposal of proposals) {
      if (proposal.status !== 'open') continue
      const outcome = evaluateProposalOutcome(proposal, votes, members.length, nowMs)
      if (outcome !== 'open') {
        try {
          await promoteProposalIfAdopted(groupId, proposal, outcome, memberId)
          closedAny = true
        } catch {
          // Another member may have already closed this proposal concurrently.
        }
      }
    }

    let items = itemsSnap.docs.map(d => mapItineraryItem(d.data()))
    if (closedAny) {
      const [freshProposals, freshItems] = await Promise.all([
        getDocs(query(collection(db, base, 'discussionProposals'), orderBy('createdAt', 'desc'), limit(200))),
        getDocs(query(collection(db, base, 'items'), orderBy('createdAt', 'asc'), limit(200))),
      ])
      proposals = freshProposals.docs.map(d => mapDiscussionProposal(d.data()))
      items = freshItems.docs.map(d => mapItineraryItem(d.data()))
    }

    const comments: DiscussionComment[] = commentsSnap.docs.map(d => {
      const data = d.data()
      return {
        id: String(data.id),
        proposal_id: String(data.proposal_id),
        member_id: String(data.member_id),
        body: String(data.body),
        created_at: isoFromField(data.created_at),
      }
    })

    const checklist: ChecklistItem[] = checklistSnap.docs.map(d => {
      const data = d.data()
      return {
        id: String(data.id),
        text: String(data.text),
        created_by: String(data.created_by),
        ticked_by: typeof data.ticked_by === 'string' ? data.ticked_by : null,
        ticked_at: typeof data.ticked_at === 'string' ? data.ticked_at : null,
        ticked_members: Array.isArray(data.ticked_members) ? data.ticked_members.map(String) : [],
      }
    })

    const budget: BudgetItem[] = budgetSnap.docs.map(d => {
      const data = d.data()
      return {
        id: String(data.id),
        title: String(data.title),
        category: data.category,
        amount: Number(data.amount),
        currency: String(data.currency),
      }
    })

    return {
      proposals,
      votes,
      comments,
      checklist,
      reminders,
      budget,
      items,
      memberId,
      members,
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, base)
  }
}

export async function loadTrip(groupId: string) {
  const user = auth.currentUser
  if (!user) return null
  const groupPath = `groups/${groupId}`
  let group: Group
  try {
    const snap = await getDoc(doc(db, 'groups', groupId))
    if (!snap.exists()) return null
    group = mapGroup(snap.data())
  } catch {
    // Non-members receive permission-denied on group get; show unavailable state cleanly.
    return null
  }

  try {
    const [membersSnap, proposalsSnap, votesSnap] = await Promise.all([
      getDocs(query(collection(db, groupPath, 'members'), orderBy('display_name', 'asc'), limit(200))),
      getDocs(query(collection(db, groupPath, 'tripProposals'), orderBy('createdAt', 'asc'), limit(200))),
      getDocs(query(collection(db, groupPath, 'tripVotes'), limit(500))),
    ])

    const members: Member[] = membersSnap.docs.map(d => ({
      id: String(d.data().id ?? d.id),
      display_name: String(d.data().display_name ?? ''),
    }))
    if (!members.some(m => m.id === user.uid)) return null

    const proposals: Proposal[] = proposalsSnap.docs.map(d => {
      const data = d.data()
      return {
        id: String(data.id ?? d.id),
        destination: typeof data.destination === 'string' ? data.destination : null,
        country_code: typeof data.country_code === 'string' ? data.country_code : null,
        rough_dates: null,
        start_date: typeof data.start_date === 'string' ? data.start_date : null,
        end_date: typeof data.end_date === 'string' ? data.end_date : null,
        budget_estimate: typeof data.budget_estimate === 'string' ? data.budget_estimate : null,
        note: typeof data.note === 'string' ? data.note : null,
      }
    })

    const votes: Vote[] = votesSnap.docs
      .map(d => {
        const data = d.data()
        return {
          proposal_id: String(data.proposal_id),
          member_id: String(data.member_id),
          choice: data.choice as Choice,
        }
      })
      .filter(v => choices.includes(v.choice))

    const discussion = group.status === 'confirmed'
      ? await readDiscussion(groupId, user.uid, members)
      : null

    return {
      group,
      items: [] as Item[],
      memberId: user.uid,
      members,
      proposals,
      votes,
      discussion,
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, groupPath)
  }
}

export async function addProposal(groupId: string, _memberId: string, fields: ProposalFields) {
  const user = requireUser()
  const days = inclusiveDays(fields.start_date, fields.end_date)
  if (!isCountry(fields.country_code) || !isIsoDate(fields.start_date) || !isIsoDate(fields.end_date)
    || days < 1 || days > maxTripDays) {
    throw new Error('Invalid trip country or dates')
  }

  const proposalId = crypto.randomUUID()
  const path = `groups/${groupId}/tripProposals/${proposalId}`
  try {
    await setDoc(doc(db, path), {
      id: proposalId,
      member_id: user.uid,
      destination: truncate(fields.destination, 100),
      country_code: fields.country_code,
      start_date: fields.start_date,
      end_date: fields.end_date,
      budget_estimate: truncate(fields.budget_estimate, 100),
      note: truncate(fields.note, 1000),
      createdAt: serverTimestamp(),
    })
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path)
  }
}

export async function castVote(groupId: string, proposalId: string, choice: Choice) {
  const user = requireUser()
  if (!choices.includes(choice)) throw new Error('Invalid vote choice')
  const voteId = `${proposalId}_${user.uid}`
  const path = `groups/${groupId}/tripVotes/${voteId}`
  try {
    await setDoc(doc(db, path), {
      proposal_id: proposalId,
      member_id: user.uid,
      choice,
      updatedAt: serverTimestamp(),
    })
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path)
  }
}

export function tallyVotes(votes: readonly Vote[], proposalId: string): Record<Choice, number> {
  const tally = { yes: 0, maybe: 0, no: 0 }
  for (const vote of votes) {
    if (vote.proposal_id === proposalId) tally[vote.choice] += 1
  }
  return tally
}

export async function confirmTrip(groupId: string, proposalId: string) {
  requireUser()
  const proposalPath = `groups/${groupId}/tripProposals/${proposalId}`
  const groupPath = `groups/${groupId}`
  try {
    const proposalSnap = await getDoc(doc(db, proposalPath))
    if (!proposalSnap.exists()) throw new Error('Proposal not found')
    const p = proposalSnap.data()
    if (!p.country_code || !p.start_date || !p.end_date) {
      throw new Error('Proposal is missing country or dates')
    }
    await updateDoc(doc(db, groupPath), {
      status: 'confirmed',
      confirmed_proposal_id: proposalId,
      confirmed_at: new Date().toISOString(),
      confirmed_country: String(p.country_code),
      confirmed_start: String(p.start_date),
      confirmed_end: String(p.end_date),
      updatedAt: serverTimestamp(),
    })
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, groupPath)
  }
}

export async function reopenTrip(groupId: string) {
  requireUser()
  const groupPath = `groups/${groupId}`
  try {
    await updateDoc(doc(db, groupPath), {
      status: 'planning',
      confirmed_proposal_id: null,
      confirmed_at: null,
      confirmed_country: null,
      confirmed_start: null,
      confirmed_end: null,
      updatedAt: serverTimestamp(),
    })
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, groupPath)
  }
}

export function buildDiscussionEntryPayload(entry: ProposalEntry) {
  const title = truncate(entry.title, 160)
  if (!title) throw new Error('Title is required')
  const lat = typeof entry.lat === 'number' && Number.isFinite(entry.lat) ? entry.lat : null
  const lng = typeof entry.lng === 'number' && Number.isFinite(entry.lng) ? entry.lng : null
  const hasCoords = lat !== null && lng !== null
  const locationName = truncate(entry.location_name, 160)
  const placeLabel = truncate(entry.place_label ?? entry.location_name, 160)
  return {
    type: entry.type,
    title,
    body: truncate(entry.body, 2000),
    day_date: entry.day_date && isIsoDate(entry.day_date) ? entry.day_date : null,
    time: truncate(entry.time, 16),
    cost_estimate: typeof entry.cost_estimate === 'number' && Number.isFinite(entry.cost_estimate) ? entry.cost_estimate : null,
    currency: normalizeCurrency(entry.currency),
    lat: hasCoords ? lat : null,
    lng: hasCoords ? lng : null,
    simple_proposal: typeof entry.simple_proposal === 'boolean' ? entry.simple_proposal : null,
    arrangement: typeof entry.arrangement === 'boolean' ? entry.arrangement : null,
    location_name: locationName,
    place_label: placeLabel,
    sort_order: typeof entry.sort_order === 'number' && Number.isFinite(entry.sort_order) ? entry.sort_order : null,
  }
}

export async function performDiscussionAction(groupId: string, action: DiscussionAction): Promise<boolean> {
  const user = requireUser()
  const base = `groups/${groupId}`

  switch (action.kind) {
    case 'add': {
      const payload = buildDiscussionEntryPayload(action.entry)
      const nowIso = new Date().toISOString()
      if (!action.entry.as_proposal) {
        const itemId = crypto.randomUUID()
        const path = `${base}/items/${itemId}`
        try {
          await setDoc(doc(db, path), {
            id: itemId,
            ...payload,
            source_proposal_id: null,
            created_by: user.uid,
            createdAt: serverTimestamp(),
          })
          return true
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, path)
        }
      } else {
        const proposalId = crypto.randomUUID()
        const path = `${base}/discussionProposals/${proposalId}`
        const deadlineIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
        try {
          await setDoc(doc(db, path), {
            id: proposalId,
            ...payload,
            as_proposal: true,
            created_by: user.uid,
            created_at: nowIso,
            deadline_at: deadlineIso,
            status: 'open',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
          return true
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, path)
        }
      }
    }

    case 'vote': {
      const proposalPath = `${base}/discussionProposals/${action.proposalId}`
      try {
        const proposalSnap = await getDoc(doc(db, proposalPath))
        if (!proposalSnap.exists()) return false
        const proposal = mapDiscussionProposal(proposalSnap.data())
        if (proposal.status !== 'open') return false

        const voteId = `${action.proposalId}_${user.uid}`
        await setDoc(doc(db, `${base}/discussionVotes/${voteId}`), {
          proposal_id: action.proposalId,
          member_id: user.uid,
          choice: action.choice,
          updatedAt: serverTimestamp(),
        })

        const [membersSnap, votesSnap] = await Promise.all([
          getDocs(query(collection(db, base, 'members'), limit(200))),
          getDocs(query(collection(db, base, 'discussionVotes'), where('proposal_id', '==', action.proposalId), limit(200))),
        ])
        const votes: DiscussionVote[] = votesSnap.docs.map(d => ({
          proposal_id: String(d.data().proposal_id),
          member_id: String(d.data().member_id),
          choice: d.data().choice === 'reject' ? 'reject' : 'adopt',
        }))
        const outcome = evaluateProposalOutcome(proposal, votes, membersSnap.size)
        if (outcome !== 'open') {
          await promoteProposalIfAdopted(groupId, proposal, outcome, user.uid)
        }
        return true
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, proposalPath)
      }
    }

    case 'comment': {
      const body = truncate(action.body, 1000)
      if (!body) throw new Error('Comment body is required')
      const commentId = crypto.randomUUID()
      const path = `${base}/discussionComments/${commentId}`
      try {
        await setDoc(doc(db, path), {
          id: commentId,
          proposal_id: action.proposalId,
          member_id: user.uid,
          body,
          created_at: new Date().toISOString(),
          createdAt: serverTimestamp(),
        })
        return true
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path)
      }
    }

    case 'removeComment': {
      const path = `${base}/discussionComments/${action.commentId}`
      try {
        await deleteDoc(doc(db, path))
        return true
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path)
      }
    }

    case 'saveChecklist': {
      const text = truncate(action.text, 200)
      if (!text) throw new Error('Checklist text is required')
      if (action.id) {
        const path = `${base}/checklist/${action.id}`
        try {
          await updateDoc(doc(db, path), { text, updatedAt: serverTimestamp() })
          return true
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path)
        }
      } else {
        const itemId = crypto.randomUUID()
        const path = `${base}/checklist/${itemId}`
        try {
          await setDoc(doc(db, path), {
            id: itemId,
            text,
            created_by: user.uid,
            ticked_by: null,
            ticked_at: null,
            ticked_members: [],
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
          return true
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, path)
        }
      }
    }

    case 'removeChecklist': {
      const path = `${base}/checklist/${action.id}`
      try {
        const remindersSnap = await getDocs(
          query(collection(db, base, 'checklistReminders'), where('checklist_item_id', '==', action.id), limit(100)),
        )
        const batch = writeBatch(db)
        batch.delete(doc(db, path))
        for (const r of remindersSnap.docs) batch.delete(r.ref)
        await batch.commit()
        return true
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path)
      }
    }

    case 'tickChecklist': {
      const path = `${base}/checklist/${action.id}`
      try {
        const snap = await getDoc(doc(db, path))
        if (!snap.exists()) return false
        const current = Array.isArray(snap.data().ticked_members) ? snap.data().ticked_members.map(String) : []
        const nextMembers = togglePersonalTick(current, user.uid, action.ticked)
        await updateDoc(doc(db, path), {
          ticked_members: nextMembers,
          ticked_by: nextMembers.length ? nextMembers[nextMembers.length - 1] : null,
          ticked_at: nextMembers.length ? new Date().toISOString() : null,
          updatedAt: serverTimestamp(),
        })
        return true
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path)
      }
    }

    case 'setReminder': {
      const reminderId = `${action.id}_${user.uid}`
      const path = `${base}/checklistReminders/${reminderId}`
      try {
        if (!action.remindAt) {
          await deleteDoc(doc(db, path))
          return true
        }
        const recipients = action.audience === 'members'
          ? [...new Set(action.memberIds ?? [])].slice(0, MAX_LIST_SIZE)
          : []
        await setDoc(doc(db, path), {
          checklist_item_id: action.id,
          owner_member_id: user.uid,
          audience: action.audience,
          remind_at: action.remindAt.slice(0, 64),
          recipient_member_ids: recipients,
          updatedAt: serverTimestamp(),
        })
        return true
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path)
      }
    }

    case 'saveBudget': {
      const title = truncate(action.entry.title, 160)
      const currency = normalizeCurrency(action.entry.currency)
      if (!title || !currency || !Number.isFinite(action.entry.amount) || action.entry.amount < 0) {
        throw new Error('Invalid budget entry')
      }
      if (action.id) {
        const path = `${base}/budget/${action.id}`
        try {
          await updateDoc(doc(db, path), {
            title,
            category: action.entry.category,
            amount: action.entry.amount,
            currency,
            updatedAt: serverTimestamp(),
          })
          return true
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path)
        }
      } else {
        const budgetId = crypto.randomUUID()
        const path = `${base}/budget/${budgetId}`
        try {
          await setDoc(doc(db, path), {
            id: budgetId,
            title,
            category: action.entry.category,
            amount: action.entry.amount,
            currency,
            created_by: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
          return true
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, path)
        }
      }
    }

    case 'removeBudget': {
      const path = `${base}/budget/${action.id}`
      try {
        await deleteDoc(doc(db, path))
        return true
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path)
      }
    }

    case 'cancelProposal': {
      const path = `${base}/discussionProposals/${action.proposalId}`
      try {
        const [votesSnap, commentsSnap, photosSnap] = await Promise.all([
          getDocs(query(collection(db, base, 'discussionVotes'), where('proposal_id', '==', action.proposalId), limit(200))),
          getDocs(query(collection(db, base, 'discussionComments'), where('proposal_id', '==', action.proposalId), limit(200))),
          getDocs(query(collection(db, base, 'arrangementPhotos'), where('proposal_id', '==', action.proposalId), limit(20))),
        ])
        const driveIds: string[] = []
        const batch = writeBatch(db)
        batch.delete(doc(db, path))
        for (const v of votesSnap.docs) batch.delete(v.ref)
        for (const c of commentsSnap.docs) batch.delete(c.ref)
        for (const p of photosSnap.docs) {
          const fid = p.data().drive_file_id
          if (typeof fid === 'string' && fid) driveIds.push(fid)
          batch.delete(p.ref)
        }
        await batch.commit()
        for (const fid of driveIds) {
          await deleteDrivePhoto(fid)
        }
        return true
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path)
      }
    }
  }
}

export function loadPhotoDay(groupId: string, date: string): Promise<PhotoView[]> {
  return loadPhotoRange(groupId, date, date)
}

export async function loadPhotoRange(groupId: string, firstDay: string, lastDay: string): Promise<PhotoView[]> {
  requireUser()
  const path = `groups/${groupId}/photos`
  let rows: PhotoRecord[] = []
  try {
    const snap = await getDocs(
      query(
        collection(db, path),
        where('day_date', '>=', firstDay),
        where('day_date', '<=', lastDay),
        orderBy('day_date', 'asc'),
        limit(200),
      ),
    )
    rows = snap.docs
      .map(d => {
        const data = d.data()
        return {
          id: String(data.id ?? d.id),
          group_id: String(data.group_id),
          day_date: String(data.day_date),
          uploader_member_id: String(data.uploader_member_id),
          storage_path: String(data.storage_path),
          drive_file_id: typeof data.drive_file_id === 'string' ? data.drive_file_id : undefined,
          width: Number(data.width),
          height: Number(data.height),
          created_at: isoFromField(data.created_at),
          caption: typeof data.caption === 'string' ? data.caption : null,
        }
      })
      .sort((a, b) => a.day_date.localeCompare(b.day_date) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path)
  }

  return Promise.all(
    rows.map(async row => ({
      ...row,
      url: row.drive_file_id ? await resolveDrivePhotoUrl(row.drive_file_id) : null,
    })),
  )
}

export async function uploadTripPhotos(
  group: PhotoGroup,
  drafts: readonly PhotoDraft[],
  day: string,
  progress: (p: PhotoUploadProgress) => void,
) {
  if (navigator.onLine === false) throw new Error('offline')
  try {
    requireUser()
  } catch (cause) {
    throw new Error(photoError(cause, navigator.onLine))
  }

  await uploadDayPhotos(
    {
      inspect: async file => (await import('./photos/originalPhoto')).inspectOriginalPhoto(file),
      put: async (storagePath, blob, contentType) => {
        const filename = storagePath.split('/').pop() || `${crypto.randomUUID()}.jpg`
        const { fileId } = await uploadPhotoToDrive(group.groupId, filename, blob, contentType)
        return fileId
      },
      record: async photo => {
        const path = `groups/${group.groupId}/photos/${photo.id}`
        try {
          await setDoc(doc(db, path), {
            id: photo.id,
            group_id: photo.group_id,
            day_date: photo.day_date,
            uploader_member_id: photo.uploader_member_id,
            storage_path: photo.storage_path,
            drive_file_id: photo.drive_file_id ?? '',
            width: photo.width,
            height: photo.height,
            caption: photo.caption ?? null,
            created_at: new Date().toISOString(),
            createdAt: serverTimestamp(),
          })
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, path)
        }
      },
      remove: async fileId => {
        await deleteDrivePhoto(fileId)
      },
      online: () => navigator.onLine,
      makeId: () => crypto.randomUUID(),
    },
    group,
    drafts,
    day,
    progress,
  )
}

export async function downloadTripPhoto(photo: PhotoRecord, filename: string) {
  try {
    if (!photo.drive_file_id) throw new Error('generic')
    await downloadDrivePhoto(photo.drive_file_id, filename)
  } catch (cause) {
    throw new Error(photoError(cause, navigator.onLine))
  }
}

export async function deleteTripPhoto(photo: PhotoRecord) {
  try {
    requireUser()
    const path = `groups/${photo.group_id}/photos/${photo.id}`
    try {
      await deleteDoc(doc(db, path))
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path)
    }
    if (photo.drive_file_id) {
      await deleteDrivePhoto(photo.drive_file_id)
    }
  } catch (cause) {
    throw new Error(photoError(cause, navigator.onLine))
  }
}

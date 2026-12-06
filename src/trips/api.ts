import { isCountry } from './countries'
import { inclusiveDays, isIsoDate, localDate, maxTripDays } from './dates'
import { createClient } from '@supabase/supabase-js'
import type { DiscussionAction, DiscussionData, DiscussionSnapshot, DiscussionVoteChoice } from './phase4'
import type { PhotoDraft, PhotoGroup, PhotoRecord, PhotoUploadProgress, PhotoView } from './photos/photoTypes'
import { completedTrips } from './tripHistory'
import { photoError, uploadDayPhotos } from './photos/photoUpload'

function createConfiguredClient() {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim()
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()
  if (!url || !key) return null

  try {
    return createClient(url, key)
  } catch {
    return null
  }
}

let client: ReturnType<typeof createConfiguredClient> | undefined

function getClient() {
  if (client === undefined) client = createConfiguredClient()
  return client
}

export function isConfigured() {
  return getClient() !== null
}
export const choices = ['yes', 'maybe', 'no'] as const
export type Choice = (typeof choices)[number]
export type Group = {
  id: string; title: string; invite_code: string; creator_member_id: string | null
  status: 'planning' | 'confirmed'; confirmed_proposal_id: string | null; confirmed_at: string | null
}
type Member = { id: string; display_name: string }
type ProposalFields = {
  destination: string; country_code: string; start_date: string; end_date: string
  budget_estimate: string; note: string
}
type Proposal = {
  id: string; destination: string | null; country_code: string | null; rough_dates: string | null
  start_date: string | null; end_date: string | null; budget_estimate: string | null; note: string | null; item_type?: string | null
}
export const itemTypes = ['stay', 'transport', 'budget', 'see', 'eat', 'book'] as const
export type ItemType = typeof itemTypes[number]
export type Item = {
  id: string; type: ItemType; title: string; body: string | null; day_date: string | null
  cost_estimate: number | null; currency: string | null
  meta: Partial<Record<'flight' | 'seat' | 'gate', string> & { category: string }>
}
export type Vote = { proposal_id: string; member_id: string; choice: Choice }
type JoinResult =
  | { status: 'joined'; groupId: string }
  | { status: 'duplicate'; memberId: string; displayName: string }
  | { status: 'invalid_invite' | 'invalid_name' | 'reclaim_unavailable' }

let sessionRequest: Promise<void> | undefined

export function database() {
  const client = getClient()
  if (!client) throw new Error('Supabase configuration is missing')
  return client
}

async function establishSession() {
  const { auth } = database()
  const { data, error } = await auth.getSession()
  if (error) throw error
  if (!data.session) {
    const { error: signInError } = await auth.signInAnonymously()
    if (signInError) throw signInError
  }
}

export function ensureSession() {
  sessionRequest ??= establishSession().finally(() => { sessionRequest = undefined })
  return sessionRequest
}

function unwrap<T>({ data, error }: { data: T; error: unknown }) {
  if (error) throw error
  return data
}

// Supabase caps the number of rows returned by each request. Supply a stable
// order in each query so large groups can still see all proposals and votes.
async function readPages<T>(read: (start: number, end: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const pageSize = 500
  const rows: T[] = []
  for (let start = 0; ; start += pageSize) {
    const page = unwrap(await read(start, start + pageSize - 1)) ?? []
    rows.push(...page)
    if (page.length < pageSize) return rows
  }
}

const proposalColumns = 'id,destination,country_code,start_date,end_date,rough_dates,budget_estimate,note'

function errorCode(error: unknown) {
  return error && typeof error === 'object' && 'code' in error ? error.code : undefined
}

async function tripProposals(id: string) {
  const read = (columns: string) => readPages<Proposal>((start, end) => database().from('proposals').select(columns)
    .eq('group_id', id).order('created_at').order('id').range(start, end).returns<Proposal[]>())
  try {
    return (await read(proposalColumns + ',item_type')).filter(row => row.item_type == null)
  } catch (error) {
    // A 0002-only project can still display and confirm its legacy trip plans.
    if (errorCode(error) !== '42703' && errorCode(error) !== 'PGRST204') throw error
    return read(proposalColumns)
  }
}

const phaseArrays = ['proposals', 'votes', 'comments', 'checklist', 'budget', 'items'] as const

async function readDiscussion(id: string, memberId: string, members: Member[]): Promise<DiscussionSnapshot | null> {
  const result = await database().rpc('discussion_read', { target_group: id })
  if (errorCode(result.error) === 'PGRST202' || errorCode(result.error) === '42883') return null
  const data: unknown = unwrap(result)
  if (!data || typeof data !== 'object' || !phaseArrays.every(key => key in data && Array.isArray((data as DiscussionData)[key]))) {
    return null
  }
  const reminders = await database().rpc('read_checklist_reminders', { target_group: id })
  // An existing deployment can still load the checklist before applying 0012.
  const reminderCode = errorCode(reminders.error)
  const enabled = reminderCode !== 'PGRST202' && reminderCode !== '42883'
  return { ...(data as DiscussionData), memberId, members, ...(enabled ? { reminders: unwrap(reminders) ?? [] } : {}) }
}

export async function performDiscussionAction(target_group: string, action: DiscussionAction) {
  const db = database()
  switch (action.kind) {
    case 'add': unwrap(await db.rpc('discussion_add', { target_group, entry: action.entry })); return true
    case 'vote': {
      const vote: DiscussionVoteChoice = action.choice
      const result = unwrap(await db.rpc('discussion_vote', {
        target_group, target_proposal: action.proposalId, vote_choice: vote,
      }))
      return result !== 'closed'
    }
    case 'comment': unwrap(await db.rpc('discussion_comment', {
      target_group, target_proposal: action.proposalId, body: action.body,
    })); return true
    case 'removeComment': unwrap(await db.rpc('discussion_remove_comment', {
      target_group, target_comment: action.commentId,
    })); return true
    case 'saveChecklist': unwrap(await db.rpc('checklist_save', {
      target_group, target_item: action.id ?? null, entry_text: action.text,
    })); return true
    case 'removeChecklist': unwrap(await db.rpc('checklist_remove', { target_group, target_item: action.id })); return true
    case 'tickChecklist': unwrap(await db.rpc('checklist_tick', {
      target_group, target_item: action.id, ticked: action.ticked,
    })); return true
    case 'setReminder': unwrap(await db.rpc('set_checklist_reminder', {
      target_group, target_item: action.id, remind_at: action.remindAt, audience: action.audience,
      ...(action.memberIds?.length ? { target_members: action.memberIds } : {}),
    })); return true
    case 'saveBudget': unwrap(await db.rpc('budget_save', {
      target_group, target_item: action.id ?? null, entry: action.entry,
    })); return true
    case 'removeBudget': unwrap(await db.rpc('budget_remove', { target_group, target_item: action.id })); return true
    case 'cancelProposal': {
      const paths = unwrap(await db.rpc('discussion_cancel', {
        target_group, target_proposal: action.proposalId,
      })) as string[] | null
      // The proposal is gone; its photo files are now unattached and only the
      // uploader may delete them. Storage skips files the caller cannot remove.
      if (paths?.length) {
        try { await db.storage.from('arrangement-photos').remove(paths) } catch { /* best effort */ }
      }
      return true
    }
  }
}

const groupColumns = 'id,title,invite_code,creator_member_id,status,confirmed_proposal_id,confirmed_at'

export async function listGroups(): Promise<Pick<Group, 'id' | 'title'>[]> {
  const { data, error } = await database().auth.getSession()
  if (error) throw error
  if (!data.session) return []
  return readPages<Pick<Group, 'id' | 'title'>>((start, end) => database().from('groups').select('id,title')
    .order('created_at').order('id').range(start, end))
}

export async function listPastTrips() {
  const db = database()
  const { data, error } = await db.auth.getSession()
  if (error) throw error
  if (!data.session) return []
  type Row = Pick<Group, 'id' | 'title'> & { plan: Pick<Proposal, 'country_code' | 'start_date' | 'end_date'> | null }
  // Reuse the confirmed-plan foreign key and member-only policies. Read
  // summaries only: do not load discussion, votes, photos or signed URLs here.
  const rows = await readPages<Row>((start, end) => db.from('groups')
    .select('id,title,plan:proposals!groups_confirmed_proposal(country_code,start_date,end_date)')
    .eq('status', 'confirmed').order('id').range(start, end).returns<Row[]>())
  return completedTrips(rows.flatMap(({ id, title, plan }) => plan?.country_code && plan.start_date && plan.end_date
    ? [{ id, title, country: plan.country_code, start: plan.start_date, end: plan.end_date, to: '/groups/' + id + '/past' }]
    : []), localDate())
}
export async function renameGroup(target_group: string, new_title: string): Promise<string> {
  await ensureSession()
  return unwrap(await database().rpc('rename_group', { target_group, new_title }))
}

export async function createGroup(title: string, name: string): Promise<string> {
  await ensureSession()
  return unwrap(await database().rpc('create_group', { title, dates: null, name }))
}

export async function joinGroup(code: string, name: string, reclaimMemberId?: string): Promise<JoinResult> {
  await ensureSession()
  return unwrap(await database().rpc('join_group', {
    code: code.trim(), name: name.trim(), reclaim_member_id: reclaimMemberId ?? null,
  }))
}

export async function loadTrip(id: string) {
  await ensureSession()
  const db = database()
  const group: Group | null = unwrap(await db.from('groups').select(groupColumns).eq('id', id).maybeSingle())
  if (!group) return null
  const [members, proposals, votes, member] = await Promise.all([
    readPages<Member>((start, end) => db.from('members').select('id,display_name')
      .eq('group_id', id).order('display_name').order('id').range(start, end)),
    tripProposals(id),
    readPages<Vote>((start, end) => db.from('votes').select('proposal_id,member_id,choice')
      .eq('group_id', id).order('proposal_id').order('member_id').range(start, end).returns<Vote[]>()),
    db.rpc('my_member', { target_group: id }),
  ])
  const memberId: string | null = unwrap(member)
  if (!memberId) return null
  const discussion = group.status === 'confirmed' ? await readDiscussion(id, memberId, members) : null
  const items = group.status === 'confirmed' && !discussion ? await readPages<Item>((start, end) =>
    db.from('items').select('id,type,title,body,day_date,cost_estimate,currency,meta')
      .eq('group_id', id).eq('status', 'adopted').order('created_at').order('id').range(start, end)) : []
  return {
    group,
    items,
    memberId,
    members,
    proposals,
    votes: votes.filter(vote => choices.includes(vote.choice)),
    discussion,
  }
}

export async function addProposal(groupId: string, memberId: string, fields: ProposalFields) {
  const days = inclusiveDays(fields.start_date, fields.end_date)
  if (!isCountry(fields.country_code) || !isIsoDate(fields.start_date) || !isIsoDate(fields.end_date)
      || days < 1 || days > maxTripDays) throw new Error('Invalid trip country or dates')

  unwrap(await database().from('proposals').insert({
    group_id: groupId, member_id: memberId, ...fields, destination: fields.destination.trim() || null,
  }))
}

export async function castVote(groupId: string, proposalId: string, choice: Choice) {
  unwrap(await database().rpc('cast_vote', {
    target_group: groupId, target_proposal: proposalId, vote_choice: choice,
  }))
}

export function tallyVotes(votes: readonly Vote[], proposalId: string): Record<Choice, number> {
  const tally = { yes: 0, maybe: 0, no: 0 }
  for (const vote of votes) {
    if (vote.proposal_id === proposalId) tally[vote.choice] += 1
  }
  return tally
}

export async function confirmTrip(groupId: string, proposalId: string) {
  unwrap(await database().rpc('confirm_trip', { group_id: groupId, proposal_id: proposalId }))
}

export async function reopenTrip(groupId: string) {
  unwrap(await database().rpc('reopen_trip', { group_id: groupId }))
}


const photoBucket = 'trip-photos'
const photoUrlSeconds = 300
const photoColumns = 'id,group_id,day_date,uploader_member_id,storage_path,width,height,created_at'

export function loadPhotoDay(groupId: string, date: string): Promise<PhotoView[]> {
  return loadPhotoRange(groupId, date, date)
}

export async function loadPhotoRange(groupId: string, firstDay: string, lastDay: string): Promise<PhotoView[]> {
  await ensureSession()
  const db = database()
  const read = (columns: string) => readPages<PhotoRecord>((start, end) => db.from('photos').select(columns)
    .eq('group_id', groupId).gte('day_date', firstDay).lte('day_date', lastDay).order('day_date').order('created_at').order('id').range(start, end)
    .returns<PhotoRecord[]>())
  let rows: PhotoRecord[]
  try { rows = await read(photoColumns + ',caption') }
  catch (error) {
    if (errorCode(error) !== '42703' && errorCode(error) !== 'PGRST204') throw error
    rows = await read(photoColumns)
  }
  const links = new Map<string, string>()
  for (let i = 0; i < rows.length; i += 50) {
    const batch = rows.slice(i, i + 50)
    const signed = unwrap(await db.storage.from(photoBucket)
      .createSignedUrls(batch.map(photo => photo.storage_path), photoUrlSeconds))
    for (const link of signed ?? []) {
      if (link.path && link.signedUrl && !link.error) links.set(link.path, link.signedUrl)
    }
  }
  return rows.map(row => ({ ...row, url: links.get(row.storage_path) ?? null }))
}

export async function uploadTripPhotos(group: PhotoGroup, drafts: readonly PhotoDraft[], day: string, progress: (p: PhotoUploadProgress) => void) {
  if (navigator.onLine === false) throw new Error('offline')
  try { await ensureSession() } catch (cause) { throw new Error(photoError(cause, navigator.onLine)) }
  const db = database()
  const bucket = db.storage.from(photoBucket)
  await uploadDayPhotos({
    inspect: async file => (await import('./photos/originalPhoto')).inspectOriginalPhoto(file),
    put: async (path, data, contentType) => {
      unwrap(await bucket.upload(path, data, { contentType, upsert: false, cacheControl: '60' }))
    },
    record: async photo => { unwrap(await db.from('photos').insert(photo)) },
    remove: async path => { unwrap(await bucket.remove([path])) },
    online: () => navigator.onLine,
    makeId: () => crypto.randomUUID(),
  }, group, drafts, day, progress)
}

export async function downloadTripPhoto(photo: PhotoRecord, filename: string) {
  try {
    const data = unwrap(await database().storage.from(photoBucket)
      .createSignedUrl(photo.storage_path, photoUrlSeconds))
    if (!data?.signedUrl) throw new Error('generic')
    // Encode Unicode filenames exactly once, preserving the short-lived token.
    const url = new URL(data.signedUrl)
    url.searchParams.set('download', filename)
    const link = document.createElement('a')
    link.href = url.href
    link.download = filename
    link.rel = 'noopener'
    document.body.append(link)
    try { link.click() } finally { link.remove() }
  } catch (cause) {
    throw new Error(photoError(cause, navigator.onLine))
  }
}

export async function deleteTripPhoto(photo: PhotoRecord) {
  try {
    const db = database()
    // Remove the storage object first so a failed delete cannot orphan visible data.
    unwrap(await db.storage.from(photoBucket).remove([photo.storage_path]))
    const removed = unwrap(await db.from('photos').delete().eq('id', photo.id)
      .eq('group_id', photo.group_id).select('id'))
    if (!removed?.length) throw new Error('generic')
  } catch (cause) {
    throw new Error(photoError(cause, navigator.onLine))
  }
}

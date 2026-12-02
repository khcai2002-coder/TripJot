import { createClient } from '@supabase/supabase-js'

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
export type Group = { id: string; title: string; dates: string | null; invite_code: string }
type Member = { id: string; display_name: string }
type ProposalFields = { destination: string; rough_dates: string; budget_estimate: string; note: string }
type Proposal = { id: string; destination: string; rough_dates: string | null; budget_estimate: string | null; note: string | null }
export type Vote = { proposal_id: string; member_id: string; choice: Choice }
type JoinResult =
  | { status: 'joined'; groupId: string }
  | { status: 'duplicate'; memberId: string; displayName: string }
  | { status: 'invalid_invite' | 'invalid_name' | 'reclaim_unavailable' }

let sessionRequest: Promise<void> | undefined

function database() {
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

function ensureSession() {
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

const groupColumns = 'id,title,dates,invite_code'

export async function listGroups(): Promise<Group[]> {
  await ensureSession()
  return readPages<Group>((start, end) => database().from('groups').select(groupColumns)
    .order('created_at').order('id').range(start, end))
}

export async function createGroup(title: string, dates: string, name: string): Promise<string> {
  await ensureSession()
  return unwrap(await database().rpc('create_group', { title, dates, name }))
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
    readPages<Proposal>((start, end) => db.from('proposals').select('id,destination,rough_dates,budget_estimate,note')
      .eq('group_id', id).order('created_at').order('id').range(start, end)),
    readPages<Vote>((start, end) => db.from('votes').select('proposal_id,member_id,choice')
      .eq('group_id', id).order('proposal_id').order('member_id').range(start, end).returns<Vote[]>()),
    db.rpc('my_member', { target_group: id }),
  ])
  const memberId: string | null = unwrap(member)
  if (!memberId) return null
  return {
    group,
    memberId,
    members,
    proposals,
    votes,
  }
}

export async function addProposal(groupId: string, memberId: string, fields: ProposalFields) {
  unwrap(await database().from('proposals').insert({
    group_id: groupId, member_id: memberId, ...fields, destination: fields.destination.trim(),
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

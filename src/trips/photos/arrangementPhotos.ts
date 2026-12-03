import { database, ensureSession, performDiscussionAction } from '../api'
import type { ProposalEntry } from '../phase4'
import type { OriginalPhotoExtension } from './originalPhoto'
import { photoError } from './photoUpload'

export const MAX_ARRANGEMENT_PHOTOS = 5
const bucketName = 'arrangement-photos'
const signedSeconds = 5 * 60

export type ArrangementPhoto = {
  id: string
  url: string
  width: number
  height: number
}

export type ArrangementPhotoGroups = {
  byItem: Record<string, ArrangementPhoto[]>
  byProposal: Record<string, ArrangementPhoto[]>
}

type AttachmentDraft = { id: string; extension: OriginalPhotoExtension; width: number; height: number }
type AttachmentRow = {
  id: string; item_id: string | null; proposal_id: string | null; path: string
  width: number; height: number
}

function unwrap<T>({ data, error }: { data: T; error: unknown }) {
  if (error) throw error
  return data
}

export async function addArrangementWithPhotos(
  groupId: string, memberId: string, entry: ProposalEntry, files: readonly File[],
): Promise<void> {
  if (!files.length) {
    await performDiscussionAction(groupId, { kind: 'add', entry })
    return
  }
  if (files.length > MAX_ARRANGEMENT_PHOTOS) throw new Error('too_many')
  if (navigator.onLine === false) throw new Error('offline')
  const staged: string[] = []
  let definiteFailure = true
  try {
    await ensureSession()
    const db = database()
    const bucket = db.storage.from(bucketName)
    try {
      const { inspectOriginalPhoto } = await import('./originalPhoto')
      // Validate all original files before starting any network requests.
      const images = []
      for (const file of files) images.push(await inspectOriginalPhoto(file))

      const attachments: AttachmentDraft[] = []
      for (const image of images) {
        const id = crypto.randomUUID()
        const path = [groupId, memberId, `${id}.${image.extension}`].join('/')
        // Track attempted uploads too, in case a remote upload succeeded
        // but the response was lost. Cleanup can only delete staged files.
        staged.push(path)
        unwrap(await bucket.upload(path, image.blob, { contentType: image.blob.type, upsert: false, cacheControl: '60' }))
        attachments.push({ id, extension: image.extension, width: image.width, height: image.height })
      }
      definiteFailure = false
      const result = await db.rpc('discussion_add_with_photos', { target_group: groupId, entry, attachments })
      if (result.error) {
        // An explicit Postgres/PostgREST failure is rolled back; a network or
        // gateway error may hide a successful commit, so don't delete in that case.
        definiteFailure = /^(?:[0-9A-Z]{5}|PGRST\d+)$/.test(result.error.code ?? '')
        throw result.error
      }
    } catch (error) {
      if (definiteFailure && staged.length) {
        try { await bucket.remove(staged) } catch { /* best effort when connection is lost */ }
      }
      throw error
    }
  } catch (cause) {
    throw new Error(photoError(cause, navigator.onLine))
  }
}

export async function readArrangementPhotos(groupId: string): Promise<ArrangementPhotoGroups> {
  await ensureSession()
  const db = database()
  const rows = (unwrap(await db.rpc('read_arrangement_photos', { target_group: groupId })) ?? []) as AttachmentRow[]
  const groups: ArrangementPhotoGroups = { byItem: {}, byProposal: {} }
  const bucket = db.storage.from(bucketName)
  for (let i = 0; i < rows.length; i += 50) {
    const batch = rows.slice(i, i + 50)
    const results = unwrap(await bucket.createSignedUrls(batch.map(row => row.path), signedSeconds))
    const urls = new Map((results ?? []).filter(result => result.path && result.signedUrl && !result.error)
      .map(result => [result.path, result.signedUrl] as const))
    for (const row of batch) {
      const url = urls.get(row.path)
      if (!url) continue
      const photo: ArrangementPhoto = { id: row.id, url, width: row.width, height: row.height }
      if (row.item_id) (groups.byItem[row.item_id] ??= []).push(photo)
      if (row.proposal_id) (groups.byProposal[row.proposal_id] ??= []).push(photo)
    }
  }
  return groups
}

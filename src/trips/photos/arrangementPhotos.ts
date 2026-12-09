import { collection, doc, getDocs, limit, query, serverTimestamp, writeBatch } from 'firebase/firestore'
import { auth, db, handleFirestoreError, OperationType } from '../../firebase'
import { buildDiscussionEntryPayload, performDiscussionAction } from '../api'
import type { ProposalEntry } from '../phase4'
import { deleteDrivePhoto, resolveDrivePhotoUrl, uploadPhotoToDrive } from './googleDrive'
import { photoError } from './photoUpload'

export const MAX_ARRANGEMENT_PHOTOS = 5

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

type UploadedAttachment = {
  id: string
  driveFileId: string
  storagePath: string
  width: number
  height: number
}

export async function addArrangementWithPhotos(
  groupId: string,
  memberId: string,
  entry: ProposalEntry,
  files: readonly File[],
): Promise<void> {
  if (!files.length) {
    await performDiscussionAction(groupId, { kind: 'add', entry })
    return
  }
  if (files.length > MAX_ARRANGEMENT_PHOTOS) throw new Error('too_many')
  if (navigator.onLine === false) throw new Error('offline')
  const user = auth.currentUser
  if (!user) throw new Error('drive_auth')

  const stagedFileIds: string[] = []
  try {
    const { inspectOriginalPhoto } = await import('./originalPhoto')
    const images = []
    for (const file of files) images.push(await inspectOriginalPhoto(file))

    const uploaded: UploadedAttachment[] = []
    for (const image of images) {
      const id = crypto.randomUUID()
      const storagePath = [groupId, memberId, `${id}.${image.extension}`].join('/')
      const filename = `${id}.${image.extension}`
      const { fileId } = await uploadPhotoToDrive(groupId, filename, image.blob, image.blob.type)
      stagedFileIds.push(fileId)
      uploaded.push({
        id,
        driveFileId: fileId,
        storagePath,
        width: image.width,
        height: image.height,
      })
    }

    const payload = buildDiscussionEntryPayload(entry)
    const nowIso = new Date().toISOString()
    const now = serverTimestamp()
    const batch = writeBatch(db)
    const base = `groups/${groupId}`
    let itemId: string | null = null
    let proposalId: string | null = null

    if (!entry.as_proposal) {
      itemId = crypto.randomUUID()
      batch.set(doc(db, `${base}/items/${itemId}`), {
        id: itemId,
        ...payload,
        source_proposal_id: null,
        created_by: user.uid,
        createdAt: now,
      })
    } else {
      proposalId = crypto.randomUUID()
      batch.set(doc(db, `${base}/discussionProposals/${proposalId}`), {
        id: proposalId,
        ...payload,
        as_proposal: true,
        created_by: user.uid,
        created_at: nowIso,
        deadline_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        status: 'open',
        createdAt: now,
        updatedAt: now,
      })
    }

    for (const attachment of uploaded) {
      batch.set(doc(db, `${base}/arrangementPhotos/${attachment.id}`), {
        id: attachment.id,
        group_id: groupId,
        item_id: itemId,
        proposal_id: proposalId,
        uploader_member_id: user.uid,
        storage_path: attachment.storagePath,
        drive_file_id: attachment.driveFileId,
        width: attachment.width,
        height: attachment.height,
        createdAt: now,
      })
    }

    try {
      await batch.commit()
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${base}/arrangementPhotos`)
    }
  } catch (cause) {
    for (const fid of stagedFileIds) {
      await deleteDrivePhoto(fid)
    }
    throw new Error(photoError(cause, navigator.onLine))
  }
}

export async function readArrangementPhotos(groupId: string): Promise<ArrangementPhotoGroups> {
  if (!auth.currentUser) return { byItem: {}, byProposal: {} }
  const path = `groups/${groupId}/arrangementPhotos`
  const groups: ArrangementPhotoGroups = { byItem: {}, byProposal: {} }
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)))
    const entries = await Promise.all(
      snap.docs.map(async d => {
        const data = d.data()
        const fileId = typeof data.drive_file_id === 'string' ? data.drive_file_id : ''
        const url = fileId ? await resolveDrivePhotoUrl(fileId) : null
        if (!url) return null
        return {
          itemId: typeof data.item_id === 'string' ? data.item_id : null,
          proposalId: typeof data.proposal_id === 'string' ? data.proposal_id : null,
          photo: {
            id: String(data.id ?? d.id),
            url,
            width: Number(data.width),
            height: Number(data.height),
          },
        }
      }),
    )
    for (const entry of entries) {
      if (!entry) continue
      if (entry.itemId) (groups.byItem[entry.itemId] ??= []).push(entry.photo)
      if (entry.proposalId) (groups.byProposal[entry.proposalId] ??= []).push(entry.photo)
    }
    return groups
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path)
  }
}

import { PHOTO_CAPTION_LIMIT, type NewPhoto, type PhotoDraft, type PhotoGroup, type PhotoUploadProgress } from './photoTypes'

import { MAX_ORIGINAL_PHOTO_BYTES, MAX_ORIGINAL_PHOTO_PIXELS, MAX_ORIGINAL_PHOTO_SIDE, originalPhotoMime, type OriginalPhoto } from './originalPhoto'

type PhotoUploadPort = {
  inspect: (file: File) => Promise<OriginalPhoto>
  put: (path: string, image: Blob, contentType: string) => Promise<string | void>
  record: (photo: NewPhoto) => Promise<void>
  remove: (path: string) => Promise<void>
  online: () => boolean
  makeId: () => string
}

export function photoError(error: unknown, online = true) {
  if (!online) return 'offline'
  const object = error && typeof error === 'object' ? error as Record<string, unknown> : {}
  const code = String(object.statusCode ?? object.status ?? object.code ?? '')
  const message = String(object.message ?? '')
  if (['invalid_type', 'too_large', 'offline', 'quota', 'caption_too_long', 'drive_auth'].includes(message)) return message
  if (code === 'drive_auth' || code === '401') return 'drive_auth'
  if (code === '507' || /quota|storage limit|insufficient storage/i.test(message)) return 'quota'
  if (code === '413' || /too large|entitytoolarge|maximum allowed size/i.test(message)) return 'too_large'
  if (/failed to fetch|networkerror|network request failed|load failed/i.test(message)) return 'offline'
  return 'generic'
}

export async function uploadDayPhotos(
  port: PhotoUploadPort,
  group: Pick<PhotoGroup, 'groupId' | 'memberId'>,
  drafts: readonly PhotoDraft[],
  day: string,
  progress: (state: PhotoUploadProgress) => void,
) {
  const total = drafts.length
  let done = 0
  for (const { file, caption } of drafts) {
    try {
      const note = caption?.trim()
      if (note && note.length > PHOTO_CAPTION_LIMIT) throw new Error('caption_too_long')
      if (!port.online()) throw new Error('offline')
      progress({ done, total, phase: 'checking' })
      const packed = await port.inspect(file)
      const mime = originalPhotoMime[packed.extension]
      if (!mime || packed.blob.type !== mime || !packed.blob.size || packed.blob.size !== file.size
        || ![packed.width, packed.height].every(v => Number.isInteger(v) && v > 0)
      ) throw new Error('invalid_type')
      if (packed.blob.size > MAX_ORIGINAL_PHOTO_BYTES || packed.width > MAX_ORIGINAL_PHOTO_SIDE
        || packed.height > MAX_ORIGINAL_PHOTO_SIDE || packed.width * packed.height > MAX_ORIGINAL_PHOTO_PIXELS) {
        throw new Error('too_large')
      }
      const id = port.makeId()
      const storage_path = [group.groupId, group.memberId, `${id}.${packed.extension}`].join('/')
      progress({ done, total, phase: 'uploading' })
      const driveFileId = await port.put(storage_path, packed.blob, mime)
      try {
        await port.record({
          id, group_id: group.groupId, day_date: day, uploader_member_id: group.memberId,
          ...(note ? { caption: note } : {}),
          ...(driveFileId ? { drive_file_id: driveFileId } : {}),
          storage_path, width: packed.width, height: packed.height,
        })
      } catch (cause) {
        // Drive and Firestore are separate requests. A failed record insert should leave no unused file.
        await port.remove(driveFileId || storage_path).catch(() => {})
        throw cause
      }
      done += 1
      progress({ done, total, phase: 'uploading' })
    } catch (cause) {
      const code = photoError(cause, port.online())
      throw new Error(done ? `partial:${done}:${total}:${code}` : code)
    }
  }
}

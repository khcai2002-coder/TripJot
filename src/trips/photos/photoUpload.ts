import type { NewPhoto, PhotoGroup, PhotoUploadProgress } from './photoTypes'

type PackedPhoto = { blob: Blob; width: number; height: number; extension: 'jpg' | 'webp' }
type PhotoUploadPort = {
  compress: (file: File) => Promise<PackedPhoto>
  put: (path: string, image: Blob, contentType: string) => Promise<void>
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
  if (['invalid_type', 'too_large', 'offline', 'quota'].includes(message)) return message
  if (code === '507' || /quota|storage limit|insufficient storage/i.test(message)) return 'quota'
  if (code === '413' || /too large|entitytoolarge|maximum allowed size/i.test(message)) return 'too_large'
  if (/failed to fetch|networkerror|network request failed|load failed/i.test(message)) return 'offline'
  return 'generic'
}

export async function uploadDayPhotos(
  port: PhotoUploadPort,
  group: Pick<PhotoGroup, 'groupId' | 'memberId'>,
  files: readonly File[],
  day: string,
  progress: (state: PhotoUploadProgress) => void,
) {
  const total = files.length
  let done = 0
  for (const file of files) {
    try {
      if (!port.online()) throw new Error('offline')
      progress({ done, total, phase: 'compressing' })
      const packed = await port.compress(file)
      const mime = packed.extension === 'jpg' ? 'image/jpeg' : packed.extension === 'webp' ? 'image/webp' : ''
      if (packed.blob === file || !mime || packed.blob.type !== mime || packed.blob.size === 0
        || ![packed.width, packed.height].every(v => Number.isInteger(v) && v > 0 && v <= 1600)) {
        throw new Error('invalid_type')
      }
      if (packed.blob.size > 1_000_000) throw new Error('too_large')
      const id = port.makeId()
      const storage_path = [group.groupId, group.memberId, `${id}.${packed.extension}`].join('/')
      progress({ done, total, phase: 'uploading' })
      await port.put(storage_path, packed.blob, mime)
      try {
        await port.record({
          id, group_id: group.groupId, day_date: day, uploader_member_id: group.memberId,
          storage_path, width: packed.width, height: packed.height,
        })
      } catch (cause) {
        // Storage and Postgres are separate requests. A failed record insert should leave no unused file.
        await port.remove(storage_path).catch(() => {})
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

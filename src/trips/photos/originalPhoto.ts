export const MAX_ORIGINAL_PHOTO_BYTES = 20 * 1024 * 1024
export const MAX_ORIGINAL_PHOTO_SIDE = 12_000
export const MAX_ORIGINAL_PHOTO_PIXELS = 48_000_000
export const ORIGINAL_PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif'

export const originalPhotoMime = {
  jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
} as const
export type OriginalPhotoExtension = keyof typeof originalPhotoMime
export type OriginalPhoto = { blob: Blob; width: number; height: number; extension: OriginalPhotoExtension }

function invalid(): never { throw new Error('invalid_type') }

async function dimensions(blob: Blob) {
  if (typeof createImageBitmap === 'function') {
    try {
      const image = await createImageBitmap(blob)
      try { return { width: image.width, height: image.height } }
      finally { image.close() }
    } catch {
      // Browser image display may support an animated format even when
      // createImageBitmap does not. This does not encode or alter its bytes.
    }
  }
  if (typeof Image === 'undefined') return invalid()
  const url = URL.createObjectURL(blob)
  try {
    return await new Promise<{ width: number; height: number }>((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight })
      image.onerror = () => reject(new Error('invalid_type'))
      image.src = url
    })
  } finally { URL.revokeObjectURL(url) }
}

export async function inspectOriginalPhoto(file: File): Promise<OriginalPhoto> {
  if (file.size > MAX_ORIGINAL_PHOTO_BYTES) throw new Error('too_large')
  const prefix = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const matches = (...bytes: number[]) => bytes.every((byte, index) => prefix[index] === byte)
  const text = String.fromCharCode(...prefix)
  const extension = matches(0xff, 0xd8, 0xff) ? 'jpg'
    : matches(137, 80, 78, 71, 13, 10, 26, 10) ? 'png'
      : /^GIF8[79]a/.test(text) ? 'gif' : text.startsWith('RIFF') && text.slice(8) === 'WEBP' ? 'webp' : null
  if (!extension) return invalid()
  const mime = originalPhotoMime[extension]
  if (file.type && file.type !== 'application/octet-stream' && file.type !== mime
    && !(extension === 'jpg' && file.type === 'image/pjpeg')) return invalid()
  // Retag missing/legacy MIME only; slice keeps every byte, including animation and metadata.
  const blob = file.type === mime ? file : file.slice(0, file.size, mime)
  const { width, height } = await dimensions(blob)
  if (!width || !height) return invalid()
  if (width > MAX_ORIGINAL_PHOTO_SIDE || height > MAX_ORIGINAL_PHOTO_SIDE || width * height > MAX_ORIGINAL_PHOTO_PIXELS) {
    throw new Error('too_large')
  }
  return { blob, width, height, extension }
}

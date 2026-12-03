const INPUT_CAP = 20 * 1024 * 1024
const OUTPUT_CAP = 200 * 1024
const MAX_SIDE = 1600
const MAX_INPUT_SIDE = 10_000
const MAX_PIXELS = 32_000_000
const mimeTypes = new Set(['image/jpeg', 'image/pjpeg', 'image/png', 'image/webp', 'application/octet-stream', ''])
const qualities = [.82, .72, .62, .51, .42]
const jpegFrames = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf])

type Bytes = Uint8Array<ArrayBuffer>
type Span = { start: number; end: number }
type Raster = { blob: Blob; orientation: number }
type Decoded = { source: CanvasImageSource; width: number; height: number; dispose: () => void }
type CompressedPhoto = { blob: Blob; width: number; height: number; extension: 'jpg' | 'webp' }

function invalid(): never { throw new Error('invalid_type') }
function tooLarge(): never { throw new Error('too_large') }

function verifyDimensions(width: number, height: number) {
  if (!width || !height) invalid()
  if (width > MAX_INPUT_SIDE || height > MAX_INPUT_SIDE || width * height > MAX_PIXELS) tooLarge()
}

function matches(bytes: Bytes, offset: number, code: string) {
  for (let i = 0; i < code.length; i++) if (bytes[offset + i] !== code.charCodeAt(i)) return false
  return true
}

function exifOrientation(bytes: Bytes, data: DataView, start: number, end: number): number | undefined {
  if (matches(bytes, start, 'Exif\0\0')) start += 6
  if (start + 8 > end) return
  const little = matches(bytes, start, 'II')
  if ((!little && !matches(bytes, start, 'MM')) || data.getUint16(start + 2, little) !== 42) return
  const ifd = start + data.getUint32(start + 4, little)
  if (ifd < start + 8 || ifd + 2 > end) return
  const count = data.getUint16(ifd, little)
  if (ifd + 2 + count * 12 > end) return
  for (let i = 0; i < count; i++) {
    const at = ifd + 2 + i * 12
    if (data.getUint16(at, little) !== 0x0112 || data.getUint16(at + 2, little) !== 3
        || data.getUint32(at + 4, little) !== 1) continue
    const value = data.getUint16(at + 8, little)
    if (value >= 1 && value <= 8) return value
  }
}

function withoutMetadata(bytes: Bytes, skipped: Span[], type: string) {
  const parts: BlobPart[] = []
  let offset = 0
  for (const span of skipped) {
    parts.push(bytes.subarray(offset, span.start))
    offset = span.end
  }
  parts.push(bytes.subarray(offset))
  return new Blob(parts, { type })
}

function jpeg(bytes: Bytes, data: DataView): Raster {
  let position = 2
  let dimensions = false
  let orientation: number | undefined
  const skipped: Span[] = []
  while (position + 1 < bytes.length) {
    const start = position
    if (bytes[position++] !== 0xff) invalid()
    while (bytes[position] === 0xff) position++
    const tag = bytes[position++]
    if (tag === 0xda || tag === 0xd9) break
    if (tag === 0x01 || (tag >= 0xd0 && tag <= 0xd7)) continue
    if (position + 2 > bytes.length) invalid()
    const length = data.getUint16(position)
    const first = position + 2
    const end = position + length
    if (length < 2 || end > bytes.length) invalid()
    if (jpegFrames.has(tag)) {
      if (first + 6 > end) invalid()
      verifyDimensions(data.getUint16(first + 3), data.getUint16(first + 1))
      dimensions = true
    }
    if (tag === 0xe1 && first + 6 <= end && matches(bytes, first, 'Exif\0\0')) {
      orientation ??= exifOrientation(bytes, data, first + 6, end)
      skipped.push({ start, end })
    }
    position = end
  }
  if (!dimensions) invalid()
  return { blob: withoutMetadata(bytes, skipped, 'image/jpeg'), orientation: orientation ?? 1 }
}

function png(bytes: Bytes, data: DataView): Raster {
  if (bytes.length < 33 || !matches(bytes, 12, 'IHDR') || data.getUint32(8) !== 13) invalid()
  verifyDimensions(data.getUint32(16), data.getUint32(20))
  let position = 8
  let orientation: number | undefined
  const skipped: Span[] = []
  while (position + 12 <= bytes.length) {
    const length = data.getUint32(position)
    const first = position + 8
    const end = first + length + 4
    if (end > bytes.length) invalid()
    if (matches(bytes, position + 4, 'acTL')) invalid()
    if (matches(bytes, position + 4, 'eXIf')) {
      orientation ??= exifOrientation(bytes, data, first, end - 4)
      // Remove the whole chunk (including CRC) so older native decoders see neutral orientation.
      skipped.push({ start: position, end })
    }
    if (matches(bytes, position + 4, 'IEND')) {
      return { blob: withoutMetadata(bytes, skipped, 'image/png'), orientation: orientation ?? 1 }
    }
    position = end
  }
  return invalid()
}

function read24(bytes: Bytes, i: number) {
  return bytes[i] + bytes[i + 1] * 256 + bytes[i + 2] * 65_536
}

function webp(bytes: Bytes, data: DataView): Raster {
  const size = data.getUint32(4, true) + 8
  if (size !== bytes.length || size < 20) invalid()
  let position = 12
  let orientation: number | undefined
  let frame = false
  let cleanSize = 12
  const chunks: Array<Span & { extended: boolean }> = []
  while (position + 8 <= size) {
    const length = data.getUint32(position + 4, true)
    const first = position + 8
    const end = first + length + (length % 2)
    if (end > size) invalid()
    const extended = matches(bytes, position, 'VP8X')
    if (extended) {
      if (length !== 10 || bytes[first] & 2) invalid()
      verifyDimensions(read24(bytes, first + 4) + 1, read24(bytes, first + 7) + 1)
    } else if (matches(bytes, position, 'VP8L')) {
      if (length < 5 || bytes[first] !== 0x2f) invalid()
      const dimensions = data.getUint32(first + 1, true)
      verifyDimensions((dimensions & 0x3fff) + 1, ((dimensions >>> 14) & 0x3fff) + 1)
      frame = true
    } else if (matches(bytes, position, 'VP8 ')) {
      if (length < 10 || bytes[first + 3] !== 0x9d || bytes[first + 4] !== 1 || bytes[first + 5] !== 0x2a) invalid()
      verifyDimensions(data.getUint16(first + 6, true) & 0x3fff, data.getUint16(first + 8, true) & 0x3fff)
      frame = true
    } else if (matches(bytes, position, 'ANIM') || matches(bytes, position, 'ANMF')) {
      invalid()
    }
    if (matches(bytes, position, 'EXIF')) {
      orientation ??= exifOrientation(bytes, data, first, first + length)
    } else {
      chunks.push({ start: position, end, extended })
      cleanSize += end - position
    }
    position = end
  }
  if (!frame || position !== size) invalid()
  if (cleanSize === size) return { blob: new Blob([bytes], { type: 'image/webp' }), orientation: 1 }
  const clean = new Uint8Array(cleanSize)
  clean.set(bytes.subarray(0, 12))
  new DataView(clean.buffer).setUint32(4, cleanSize - 8, true)
  let offset = 12
  for (const chunk of chunks) {
    clean.set(bytes.subarray(chunk.start, chunk.end), offset)
    if (chunk.extended) clean[offset + 8] &= ~8 // Clear the VP8X EXIF feature flag.
    offset += chunk.end - chunk.start
  }
  return { blob: new Blob([clean], { type: 'image/webp' }), orientation: orientation ?? 1 }
}

function photoBytes(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') return file.arrayBuffer()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => reader.result instanceof ArrayBuffer ? resolve(reader.result) : reject(new Error('invalid_type'))
    reader.onerror = reader.onabort = () => reject(new Error('invalid_type'))
    reader.readAsArrayBuffer(file)
  })
}

function readRaster(bytes: Bytes) {
  const data = new DataView(bytes.buffer)
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return jpeg(bytes, data)
  if (bytes.length >= 8 && data.getUint32(0) === 0x89504e47 && data.getUint32(4) === 0x0d0a1a0a) return png(bytes, data)
  if (matches(bytes, 0, 'RIFF') && matches(bytes, 8, 'WEBP')) return webp(bytes, data)
  return invalid()
}

async function decodePhoto(blob: Blob): Promise<Decoded> {
  if (typeof createImageBitmap === 'function') {
    try {
      const image = await createImageBitmap(blob)
      return { source: image, width: image.width, height: image.height, dispose: () => image.close() }
    } catch {
      // Older Safari may only expose the right decoder through the HTML image path.
    }
  }
  const url = URL.createObjectURL(blob)
  const image = new Image()
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('invalid_type'))
      image.src = url
    })
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, dispose: () => {
      URL.revokeObjectURL(url)
      image.removeAttribute('src')
    } }
  } catch {
    URL.revokeObjectURL(url)
    return invalid()
  }
}

function paint(context: CanvasRenderingContext2D, source: CanvasImageSource, width: number, height: number, orientation: number) {
  const matrices = [
    [1, 0, 0, 1, 0, 0], [-1, 0, 0, 1, width, 0], [-1, 0, 0, -1, width, height], [1, 0, 0, -1, 0, height],
    [0, 1, 1, 0, 0, 0], [0, 1, -1, 0, height, 0], [0, -1, -1, 0, height, width], [0, -1, 1, 0, 0, width],
  ] as const
  context.fillStyle = '#fff'
  context.fillRect(0, 0, orientation >= 5 ? height : width, orientation >= 5 ? width : height)
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  const [a, b, c, d, e, f] = matrices[orientation - 1]
  context.setTransform(a, b, c, d, e, f)
  context.drawImage(source, 0, 0, width, height)
}

async function encode(canvas: HTMLCanvasElement, quality: number) {
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality))
  if (!blob || !blob.size || blob.type !== 'image/jpeg') return invalid()
  return blob
}

export async function compressPhoto(file: File): Promise<CompressedPhoto> {
  if (file.size > INPUT_CAP) tooLarge()
  if (!file.size || !mimeTypes.has(file.type.toLowerCase())) invalid()
  try {
    const { blob, orientation } = readRaster(new Uint8Array(await photoBytes(file)))
    const decoded = await decodePhoto(blob)
    let canvas: HTMLCanvasElement | undefined
    try {
      verifyDimensions(decoded.width, decoded.height)
      canvas = document.createElement('canvas')
      const context = canvas.getContext('2d', { alpha: false })
      if (!context) return invalid()
      const long = Math.max(decoded.width, decoded.height)
      let target = Math.min(MAX_SIDE, long)
      for (;;) {
        const width = Math.max(1, Math.round(decoded.width * target / long))
        const height = Math.max(1, Math.round(decoded.height * target / long))
        canvas.width = orientation >= 5 ? height : width
        canvas.height = orientation >= 5 ? width : height
        paint(context, decoded.source, width, height, orientation)
        for (const quality of qualities) {
          const output = await encode(canvas, quality)
          if (output.size <= OUTPUT_CAP) return { blob: output, width: canvas.width, height: canvas.height, extension: 'jpg' }
        }
        if (target <= 192) return tooLarge()
        target = Math.max(192, Math.floor(target * .8))
      }
    } finally {
      if (canvas) { canvas.width = 0; canvas.height = 0 }
      decoded.dispose()
    }
  } catch (error) {
    if (error instanceof Error && error.message === 'too_large') throw error
    return invalid()
  }
}

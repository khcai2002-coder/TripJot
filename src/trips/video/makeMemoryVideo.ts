import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, canEncodeVideo } from 'mediabunny'
import { slideLength, videoSize, type MemoryPhoto, type VideoPreset, type VideoOrientation } from './memoryModel'

const fps = 24

function fitText(ctx: CanvasRenderingContext2D, value: string, max: number) {
  const chars = Array.from(value.replace(/\s+/g, ' ').trim())
  if (chars.length > 120) chars.splice(120, chars.length - 120, '…')
  let fitted = chars.join('')
  while (ctx.measureText(fitted).width > max && chars.length) {
    chars.pop()
    fitted = chars.join('') + '…'
  }
  return fitted
}

function scrapbook(
  ctx: CanvasRenderingContext2D, bitmap: ImageBitmap | HTMLImageElement, title: string, photo: MemoryPhoto,
  label: string, index: number, total: number, landscape: boolean,
) {
  const layoutWidth = landscape ? 1280 : 720
  const layoutHeight = landscape ? 720 : 1280
  const ink = '#1e1e1e'
  ctx.fillStyle = '#faf2dc'
  ctx.fillRect(0, 0, layoutWidth, layoutHeight)
  ctx.strokeStyle = '#dfd1af'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let x = 16; x < layoutWidth; x += 24) { ctx.moveTo(x, 0); ctx.lineTo(x, layoutHeight) }
  for (let y = 16; y < layoutHeight; y += 24) { ctx.moveTo(0, y); ctx.lineTo(layoutWidth, y) }
  ctx.stroke()
  const labelY = landscape ? 39 : 88
  const titleY = landscape ? 54 : 114
  ctx.fillStyle = '#f8d66f'
  ctx.fillRect(40, titleY, layoutWidth - 80, landscape ? 61 : 80)
  ctx.fillStyle = ink
  ctx.font = 'bold 43px system-ui, sans-serif'
  ctx.fillText(fitText(ctx, title, layoutWidth - 125), 60, titleY + (landscape ? 45 : 54))
  ctx.font = 'bold 25px system-ui, sans-serif'
  ctx.fillText(fitText(ctx, label, layoutWidth - 125), 43, labelY)

  const frame = landscape
    ? { y: 147, h: 446, contentY: 163, contentH: 377, dateY: 573, captionY: 646, countY: 686 }
    : { y: 259, h: 748, contentY: 280, contentH: 652, dateY: 973, captionY: 1107, countY: 1197 }
  const frameW = layoutWidth - 84
  ctx.fillRect(48, frame.y + 7, frameW, frame.h)
  ctx.fillStyle = '#fffaf0'
  ctx.fillRect(41, frame.y, frameW, frame.h)
  ctx.strokeStyle = ink
  ctx.lineWidth = 4
  ctx.strokeRect(41, frame.y, frameW, frame.h)
  const sourceWidth = bitmap instanceof HTMLImageElement ? bitmap.naturalWidth : bitmap.width
  const sourceHeight = bitmap instanceof HTMLImageElement ? bitmap.naturalHeight : bitmap.height
  const scale = Math.min((frameW - 42) / sourceWidth, frame.contentH / sourceHeight)
  const w = sourceWidth * scale, h = sourceHeight * scale
  ctx.drawImage(bitmap, (layoutWidth - w) / 2, frame.contentY + (frame.contentH - h) / 2, w, h)
  ctx.fillStyle = '#f8d66f'
  ctx.fillRect((layoutWidth - 108) / 2, frame.y - 18, 108, 31)
  ctx.fillStyle = ink
  ctx.font = 'bold 29px system-ui, sans-serif'
  ctx.fillText(photo.date, 64, frame.dateY)
  if (photo.caption) {
    ctx.font = 'bold 28px system-ui, sans-serif'
    ctx.fillText(fitText(ctx, photo.caption, layoutWidth - 118), 58, frame.captionY)
  }
  ctx.font = 'bold 24px system-ui, sans-serif'
  ctx.fillText(String(index + 1).padStart(2, '0') + ' / ' + String(total).padStart(2, '0'), 58, frame.countY)
}

export async function makeMemoryVideo(
  photos: readonly MemoryPhoto[], title: string, label: string, signal: AbortSignal, progress: (percent: number) => void, preset: VideoPreset, orientation: VideoOrientation,
) {
  const landscape = orientation === 'landscape'
  const { width, height, bitrate } = videoSize(preset, orientation)
  signal.throwIfAborted()
  if (!photos.length || !await canEncodeVideo('avc', { width, height, bitrate, frameRate: fps })) {
    throw new Error('unsupported')
  }
  signal.throwIfAborted()
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw new Error('unsupported')
  ctx.scale(width / (landscape ? 1280 : 720), height / (landscape ? 720 : 1280))
  const target = new BufferTarget()
  const out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target })
  const video = new CanvasSource(canvas, { codec: 'avc', bitrate })
  out.addVideoTrack(video, { frameRate: fps })
  const total = Math.round(slideLength(photos.length) * photos.length * fps)
  const stop = () => { void out.cancel().catch(() => {}) }
  signal.addEventListener('abort', stop, { once: true })
  try {
    await out.start()
    for (const [index, photo] of photos.entries()) {
      signal.throwIfAborted()
      const response = await fetch(photo.url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
      if (!response.ok) throw new Error('photo')
      const blob = await response.blob()
      // Demo artwork can be SVG with only a viewBox. Some Chromium builds
      // cannot turn it into an ImageBitmap, but can render it as an image.
      const bitmap = await createImageBitmap(blob).catch(() => null)
      if (bitmap) {
        try { scrapbook(ctx, bitmap, title, photo, label, index, photos.length, landscape) }
        finally { bitmap.close() }
      } else {
        const url = URL.createObjectURL(blob)
        try {
          const picture = new Image()
          picture.src = url
          await picture.decode()
          scrapbook(ctx, picture, title, photo, label, index, photos.length, landscape)
        } finally { URL.revokeObjectURL(url) }
      }
      const first = Math.floor(index * total / photos.length)
      const last = Math.floor((index + 1) * total / photos.length)
      for (let i = first; i < last; i++) {
        signal.throwIfAborted()
        await video.add(i / fps, 1 / fps, { keyFrame: i === first })
        if (i % 12 === 0) progress(Math.round(98 * (i + 1) / total))
      }
    }
    video.close()
    await out.finalize()
    signal.throwIfAborted()
    if (!target.buffer?.byteLength) throw new Error('encode')
    progress(100)
    return new Blob([target.buffer], { type: 'video/mp4' })
  } catch (error) {
    await out.cancel().catch(() => {})
    throw error
  } finally {
    signal.removeEventListener('abort', stop)
    canvas.width = 1
    canvas.height = 1
  }
}

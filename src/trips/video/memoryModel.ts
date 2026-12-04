export type MemoryPhoto = { id: string; url: string; date: string; caption?: string }
type WallPhoto = { id: string; url: string | null; day_date: string; caption?: string | null }
type Arrangement = { id: string; day_date: string | null; title: string }
type ArrangementPhoto = { id: string; url: string }
export const limitPhotos = 12

export function collectMemoryPhotos(wall: WallPhoto[], items: Arrangement[], attachments: Record<string, ArrangementPhoto[]>): MemoryPhoto[] {
  const photos: MemoryPhoto[] = []
  const seen = new Set<string>()
  function add(photo: MemoryPhoto) {
    if (seen.has(photo.url)) return
    seen.add(photo.url)
    photos.push(photo)
  }
  for (const p of wall) if (p.url) add({ id: 'wall:' + p.day_date + ':' + p.id, date: p.day_date, url: p.url, caption: p.caption || undefined })
  for (const item of items) {
    if (!item.day_date) continue
    for (const photo of attachments[item.id] ?? []) {
      add({ id: 'arrangement:' + item.id + ':' + photo.id, date: item.day_date, url: photo.url, caption: item.title })
    }
  }
  return photos.sort((a, b) => a.date.localeCompare(b.date))
}

export function togglePhoto(ids: string[], id: string) {
  if (ids.includes(id)) return ids.filter(item => item !== id)
  return ids.length < limitPhotos ? [...ids, id] : ids
}

export function movePhoto(ids: string[], index: number, delta: -1 | 1) {
  const dest = index + delta
  if (index < 0 || dest < 0 || index >= ids.length || dest >= ids.length) return ids
  const updated = [...ids]
  const [id] = updated.splice(index, 1)
  updated.splice(dest, 0, id)
  return updated
}

export function slideLength(count: number) {
  return count > 0 ? Math.max(15, Math.min(30, count * 3)) / count : 0
}

export function safeVideoName(title: string) {
  const name = Array.from(title.replace(/[<>:"/\\|?*\u0000-\u001F]/g, '-').trim().replace(/^[.]+|[. ]+$/g, '')).slice(0, 70).join('')
  return (name || 'TripMate') + '.mp4'
}

export const videoPresets = {
  '1080p': { width: 1080, height: 1920, bitrate: 6_000_000 },
  '4k': { width: 2160, height: 3840, bitrate: 22_000_000 },
} as const
export type VideoPreset = keyof typeof videoPresets
export const defaultVideoPreset: VideoPreset = '1080p'

export type VideoOrientation = 'portrait' | 'landscape'
export const defaultVideoOrientation: VideoOrientation = 'portrait'
export function videoSize(preset: VideoPreset, orientation: VideoOrientation) {
  const { width, height, bitrate } = videoPresets[preset]
  return orientation === 'landscape' ? { width: height, height: width, bitrate } : { width, height, bitrate }
}

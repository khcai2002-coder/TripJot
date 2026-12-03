import { useEffect, useRef, useState } from 'react'
import type { PhotoDraft, PhotoUploadProgress, PhotoView } from './photoTypes'
import { uploadDayPhotos } from './photoUpload'

export type PreviewPhotoWall = {
  photos: PhotoView[]
  upload: (drafts: readonly PhotoDraft[], day: string, progress: (p: PhotoUploadProgress) => void) => Promise<void>
}

export function usePreviewPhotoWall(enabled: boolean): PreviewPhotoWall | undefined {
  const [photos, setPhotos] = useState<PhotoView[]>([])
  const urls = useRef(new Set<string>())
  const enabledRef = useRef(false)
  useEffect(() => {
    const activeUrls = urls.current
    enabledRef.current = enabled
    return () => {
      enabledRef.current = false
      for (const url of activeUrls) URL.revokeObjectURL(url)
      activeUrls.clear()
    }
  }, [enabled])

  if (!enabled) return undefined
  return {
    photos,
    upload: async (drafts, day, progress) => {
      const staged = new Map<string, Blob>()
      await uploadDayPhotos({
        inspect: async file => (await import('./originalPhoto')).inspectOriginalPhoto(file),
        put: async (path, blob) => { staged.set(path, blob) },
        record: async photo => {
          const blob = staged.get(photo.storage_path)
          if (!blob || !enabledRef.current) throw new Error('generic')
          const url = URL.createObjectURL(blob)
          urls.current.add(url)
          staged.delete(photo.storage_path)
          setPhotos(previous => [...previous, { ...photo, url, created_at: new Date().toISOString() }])
        },
        remove: async path => { staged.delete(path) },
        online: () => enabledRef.current,
        makeId: () => crypto.randomUUID(),
      }, { groupId: 'private-preview', memberId: 'photo-demo-member' }, drafts, day, progress)
    },
  }
}

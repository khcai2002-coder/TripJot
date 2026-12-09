import { useEffect, useState } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { useT } from '../../i18n/Language'
import { deleteTripPhoto, downloadTripPhoto, loadPhotoDay, uploadTripPhotos } from '../api'
import { PhotoGallery } from './PhotoGallery'
import type { PreviewPhotoWall } from './usePreviewPhotoWall'
import type { PhotoGroup, PhotoView } from './photoTypes'

export function PhotoSection({ dayDate, start, end, group, visitSeed, demo = false, preview }: {
  dayDate: string; start: string; end: string; group?: PhotoGroup; visitSeed: string; demo?: boolean; preview?: PreviewPhotoWall
}) {
  const { t } = useT()
  const { hasDriveToken, authError, connectDrive } = useAuth()
  const [photos, setPhotos] = useState<PhotoView[]>([])
  const [unavailable, setUnavailable] = useState(false)
  const [busy, setBusy] = useState(!!group && !demo)
  const [revision, setRevision] = useState(0)
  const groupId = group?.groupId
  const refresh = () => setRevision(id => id + 1)

  useEffect(() => {
    if (!groupId || demo) return
    let active = true
    async function read(id: string) {
      try {
        const data = await loadPhotoDay(id, dayDate)
        if (active) { setPhotos(data); setUnavailable(false) }
      } catch {
        if (active) { setPhotos([]); setUnavailable(true) }
      } finally {
        if (active) setBusy(false)
      }
    }
    void read(groupId)
    return () => { active = false }
  }, [groupId, dayDate, demo, revision, hasDriveToken])

  useEffect(() => {
    if (!groupId || demo) return
    const onVisible = () => {
      if (document.visibilityState === 'visible') setRevision(id => id + 1)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [groupId, demo])

  return (
    <>
      <PhotoGallery dayDate={dayDate} start={start} end={end} photos={preview?.photos ?? photos}
        members={group?.members ?? []} memberId={group?.memberId ?? ''} creatorMemberId={group?.creatorMemberId ?? null}
        visitSeed={visitSeed} demo={demo} busy={busy} unavailable={unavailable || !group && !demo}
        needsDriveReconnect={Boolean(group && !demo && !hasDriveToken)}
        onReconnectDrive={async () => {
          if (await connectDrive()) refresh()
        }}
        onUpload={preview?.upload ?? (!group || demo ? undefined : async (drafts, day, progress) => {
          try { await uploadTripPhotos(group, drafts, day, progress) }
          finally { if (day === dayDate) refresh() }
        })}
        onDownload={!group || demo ? undefined : downloadTripPhoto}
        onDelete={!group || demo ? undefined : async photo => {
          try { await deleteTripPhoto(photo) } finally { refresh() }
        }} />
      {Boolean(group && !demo && !hasDriveToken && authError) && (
        <p className="auth-error" role="alert">{t(authError!)}</p>
      )}
    </>
  )
}

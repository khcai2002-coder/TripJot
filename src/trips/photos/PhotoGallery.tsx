import { ORIGINAL_PHOTO_ACCEPT } from './originalPhoto'
import { shiftDate } from '../dates'
import { useEffect, useId, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { Icon } from '../../components/Icon'
import { useT } from '../../i18n/Language'
import { countryImage } from '../countries'
import { dayTabs, isIsoDate } from '../dates'
import { PHOTO_CAPTION_LIMIT, type PhotoDraft, type PhotoUploadProgress, type PhotoView } from './photoTypes'
import './photo-gallery.css'

type Props = {
  dayDate: string
  start: string
  end: string
  photos: PhotoView[]
  members: readonly { id: string; display_name: string }[]
  memberId: string
  creatorMemberId: string | null
  visitSeed: string
  demo?: boolean
  busy?: boolean
  unavailable?: boolean
  onUpload?: (drafts: readonly PhotoDraft[], day: string, progress: (state: PhotoUploadProgress) => void) => Promise<void>
  onDownload?: (photo: PhotoView, filename: string) => Promise<void>
  onDelete?: (photo: PhotoView) => Promise<void>
}

const labels = {
  zh: {
    gallery: '旅行相册', openDayGallery: '打开当天相册', close: '关闭相册', empty: '当天还没有照片。', openPhoto: '查看照片',
    photo: '照片', library: '从相册选择照片', camera: '拍照上传', libraryInput: '相册文件输入',
    cameraInput: '相机文件输入', uploadDay: '上传到哪一天', back: '返回照片列表', prev: '上一张',
    next: '下一张', delete: '删除照片', download: '下载照片', cancel: '取消',
    confirm: '确认删除', asking: '确认永久删除这张照片？', uploader: '上传者',
    unknown: '旅行成员', demoUploader: '示例成员', missing: '暂时无法显示这张照片。',
    privacy: '仅本组成员可见。照片按原文件保存，可能含拍摄时间或位置；下载后可以转发。',
    demo: '示例不支持上传照片。', preview: '仅供测试。照片和配文只留在当前页面，刷新后清空，不会上传。', working: '正在读取照片…', unavailable: '暂时无法读取相册，请稍后再试。',
    checking: '正在检查原图', uploading: '正在上传照片', uploaded: '照片已上传到', previewSaved: '测试照片已添加到',
    removed: '照片已删除。', failed: '操作失败，请重试。', too_large: '照片超出大小限制：每张最多 20 MB。',
    captionFor: (name: string) => name + '的配文（选填）',
    caption: '配文（选填）', captionHint: '给照片加一句话', upload: '上传照片', caption_too_long: '每张照片的配文最多 80 字。',
    invalid_type: '无法读取图片。支持 JPG、PNG、WebP 和 GIF。',
    offline: '目前离线。恢复网络连接后再试。', quota: '本组相册容量已满。',
    partial: (done: number, total: number) => '已上传 ' + done + ' / ' + total + ' 张。',
  },
  en: {
    gallery: 'Trip photo gallery', openDayGallery: 'Open day gallery', close: 'Close photo gallery', empty: 'No photos for this day yet.', openPhoto: 'Open photo',
    photo: 'Photo', library: 'Choose photo files', camera: 'Take a photo', libraryInput: 'Photo library file input',
    cameraInput: 'Camera file input', uploadDay: 'Upload to day', back: 'Back to photo grid', prev: 'Previous photo',
    next: 'Next photo', delete: 'Delete photo', download: 'Download photo', cancel: 'Cancel',
    confirm: 'Confirm delete', asking: 'Permanently delete this photo?', uploader: 'Uploaded by',
    unknown: 'Group member', demoUploader: 'Demo member', missing: 'This photo is temporarily unavailable.',
    privacy: 'Only trip members can see these photos. Original files may include capture dates or location; downloaded files can be forwarded.',
    demo: 'Uploads are disabled in the demo.', preview: 'Test only. Photos and captions stay in this page and clear when refreshed; nothing is uploaded.', working: 'Loading photos…', unavailable: 'The photo gallery is temporarily unavailable.',
    checking: 'Checking original files', uploading: 'Uploading photos', uploaded: 'Photos uploaded to', previewSaved: 'Test photos added to',
    removed: 'Photo deleted.', failed: 'Could not finish. Try again.', too_large: 'This photo is over the 20 MB per-file limit.',
    captionFor: (name: string) => 'Caption for ' + name + ' (optional)',
    caption: 'Caption (optional)', captionHint: 'Write a line about this photo', upload: 'Upload photos', caption_too_long: 'Keep each caption to 80 characters or fewer.',
    invalid_type: 'Could not read the image. Use JPG, PNG, WebP or GIF.',
    offline: 'You are offline. Reconnect and try again.', quota: 'This trip has reached its photo capacity.',
    partial: (done: number, total: number) => 'Uploaded ' + done + ' of ' + total + ' photos.',
  },
}
type Copy = (typeof labels)[keyof typeof labels]
const slots = [0, 1, 2] as const
const frameInterval = 6_000
const stateKey = '__tripmatePhotoGallery'
const gapProperty = '--trip-photo-scrollbar-gap'

function hash(value: string) {
  let result = 2166136261
  for (const char of value) result = Math.imul(result ^ char.charCodeAt(0), 16777619)
  result ^= result >>> 16
  result = Math.imul(result, 0x85ebca6b)
  result ^= result >>> 13
  result = Math.imul(result, 0xc2b2ae35)
  return (result ^ (result >>> 16)) >>> 0
}

export function selectPhotoFrames(photos: readonly PhotoView[], visitSeed: string, offset = 0) {
  const ordered = photos
    .map(photo => ({ photo, rank: hash(visitSeed + ':' + photo.id) }))
    .sort((a, b) => a.rank - b.rank || a.photo.id.localeCompare(b.photo.id))
  return slots.slice(0, ordered.length).map(index => ordered[(index + offset) % ordered.length].photo)
}

function usePhotoRotation(visit: string, imageCount: number, galleryOpen: boolean) {
  const [position, setPosition] = useState({ visit: '', offset: 0 })
  useEffect(() => {
    if (galleryOpen || imageCount < 2) return
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    let interval: number | undefined
    const updateTimer = () => {
      window.clearInterval(interval)
      if (document.visibilityState === 'hidden' || reducedMotion?.matches) return
      interval = window.setInterval(() => {
        setPosition(previous => ({
          visit,
          offset: ((previous.visit === visit ? previous.offset : 0) + 1) % imageCount,
        }))
      }, frameInterval)
    }
    updateTimer()
    document.addEventListener('visibilitychange', updateTimer)
    reducedMotion?.addEventListener('change', updateTimer)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', updateTimer)
      reducedMotion?.removeEventListener('change', updateTimer)
    }
  }, [visit, imageCount, galleryOpen])
  return position.visit === visit ? position.offset : 0
}

const postcard = countryImage('PT')
const palettes = [
  ['#cbe6e1', '#557e72', '#b2d49c', '#f9cf81'],
  ['#f9dfd0', '#8e7156', '#e0a578', '#eee087'],
  ['#d4e1f1', '#537d8d', '#b5cadb', '#edd286'],
  ['#e4e8c5', '#76947e', '#b8aa7f', '#f1d9a7'],
]

function sampleArtwork(index: number) {
  const [sky, ridge, ground, sun] = palettes[index % palettes.length]
  const artwork = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480">'
    + '<rect width="640" height="480" fill="' + sky + '"/>'
    + '<circle cx="' + (146 + index * 62) + '" cy="138" r="60" fill="' + sun + '"/>'
    + '<path d="M0 341 98 203l98 99 107-135 139 153 83-96 115 101v155H0z" fill="' + ridge + '"/>'
    + '<path d="M0 368q120-24 250 14t390-34v132H0z" fill="' + ground + '"/>'
    + '<path d="M188 480q123-128 209-102t57-35" fill="none" stroke="#f8edda" stroke-width="9" stroke-linecap="round" stroke-dasharray="8 15"/>'
    + '<path d="m67 147 25-7 18 7m290 36 23-10 24 10m18-36 14-7 18 7" fill="none" stroke="#fff8e9" stroke-width="4" stroke-linecap="round"/>'
    + '</svg>'
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(artwork)
}

function coastalArtwork(index: number) {
  const subject = [
    '<path d="M112 187h45l10-83 32 0 7 83h60l40 13 31 40H61Z" fill="#e9c786"/><path d="M182 184h24l-5-91h-15z" fill="#fff1cf"/><path d="m182 93 12-14 12 14z" fill="#d96048"/><path d="M192 110h6m-8 33h10" stroke="#543d34" stroke-width="3"/>',
    '<path d="m116 215 31-48 13 13 31-53 36 56 24 4 27 37Z" fill="#bf976b"/><path d="m156 186 33-46 26 43m27 11 13-2 12 10" fill="none" stroke="#f4d6a1" stroke-width="5"/>',
    '<path d="M99 205h184v-20h-29v-21h-27v-18h-25v35h-35v-20h-37v20H99z" fill="#f7cf87"/><path d="m97 181 19-17 17 17m-6-20 20-16 21 16m-5 19 22-19 22 19m-9-35 16-15 14 15m-6 20 17-15 18 15m-9 18 17-13 19 13" fill="#ce694b" stroke="#965e44" stroke-width="2"/><path d="M115 186v8m30-26v10m34 6v8m35-39v12m24 7v10m26 6v9" stroke="#588b9a" stroke-width="4"/>',
  ][index]
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 250"><rect width="360" height="250" fill="#9fd7ed"/>'
    + '<path d="M0 126q105-10 190 3l170-9v130H0Z" fill="#5ea8c5"/><circle cx="70" cy="62" r="25" fill="#ffe2a1"/>'
    + '<path d="M18 99q22-12 35-5 4-11 19-8 8 1 11 8m145-25q17-10 29-4 6-11 20-8 8 2 13 8" fill="none" stroke="#fff7de" stroke-width="5" stroke-linecap="round"/>'
    + '<path d="M0 231q52-12 103-2t106-1 151-7v29H0Z" fill="#72c3d6"/>'
    + subject + '<path d="M12 210q13-4 28 0m253-6q15-4 32-1m-6 25q12-5 26-2M49 235q15-4 28 0" fill="none" stroke="#d1f1e8" stroke-width="3" stroke-linecap="round"/></svg>')
}

export function demoPhotos(dayDate: string, start: string, language: 'zh' | 'en' = 'zh'): PhotoView[] {
  const sources = dayDate === start ? [postcard ?? sampleArtwork(0), sampleArtwork(3), sampleArtwork(2)]
    : dayDate === shiftDate(start, 2) ? [0,1,2].map(coastalArtwork)
      : [...(postcard ? [postcard] : []), ...palettes.map((_, i) => sampleArtwork(i))]
  const captions = language === 'zh'
    ? ['梦想照片', '住宿照片', '旅途风景']
    : ['Dream photo', 'Where we stay', 'Along the way']
  return sources
    .map((url, i) => ({
      ...(dayDate === start && captions[i] ? { caption: captions[i] } : {}),
      id: 'photo-demo-' + i, group_id: 'demo', day_date: dayDate, uploader_member_id: 'photo-demo-member',
      storage_path: 'demo/sample-' + i + (url.startsWith('data:image/svg+xml') ? '.svg' : '.webp'), width: 640, height: 480, created_at: dayDate + 'T12:00:00Z', url,
    }))
}

function findError(value: unknown, l: Copy) {
  const message = value instanceof Error ? value.message
    : typeof value === 'object' && value !== null && 'message' in value ? String(value.message) : ''
  const partial = /^partial:(\d+):(\d+):([a-z_]+)$/.exec(message)
  const code = partial ? partial[3] : message
  const reason = code === 'too_large' || code === 'invalid_type' || code === 'offline' || code === 'quota' || code === 'caption_too_long'
    ? l[code] : l.failed
  return partial ? l.partial(Number(partial[1]), Number(partial[2])) + ' ' + reason : reason
}

function downloadName(photo: PhotoView, index: number, tripDay?: number) {
  const extension = /\.(jpe?g|png|webp|gif|svg)$/i.exec(photo.storage_path)?.[1].toLowerCase() ?? 'webp'
  const date = tripDay ? 'day' + tripDay : isIsoDate(photo.day_date) ? photo.day_date : 'photo'
  return '旅伴-' + date + '-' + (index + 1) + '.' + extension
}

export function PhotoGallery({ dayDate, start, end, photos, members, memberId, creatorMemberId,
  visitSeed, demo, busy, unavailable, onUpload, onDownload, onDelete }: Props) {
  const { language, t } = useT()
  const l = labels[language]
  const historyId = useId()
  const activeDialog = useRef<HTMLDialogElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const library = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const focusFrame = useRef<HTMLDivElement>(null)
  const gridButton = useRef<Map<string, HTMLButtonElement>>(new Map())
  const lastOpened = useRef<string | null>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const operation = useRef(false)
  const ownHistory = useRef(false)
  const historySequence = useRef(0)
  const historyToken = useRef('')
  const [opened, setOpened] = useState(false)
  const [focused, setFocused] = useState<string | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<PhotoDraft[]>([])
  const [uploadDay, setUploadDay] = useState(dayDate)
  const [progress, setProgress] = useState<PhotoUploadProgress | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const dayPhotos = photos.filter(photo => photo.day_date === dayDate)
  const displayed = demo && !dayPhotos.length ? demoPhotos(dayDate, start, language) : dayPhotos
  const available = displayed.filter(photo => photo.url)
  const frameVisit = visitSeed + ':' + dayDate
  const frameOffset = usePhotoRotation(frameVisit, available.length, opened)
  const frames = selectPhotoFrames(available, frameVisit, frameOffset)
  const days = isIsoDate(start) && isIsoDate(end) ? dayTabs(start, end) : []
  const number = days.find(day => day.date === dayDate)?.day
  const focusIndex = displayed.findIndex(photo => photo.id === focused)
  const focusPhoto = focusIndex === -1 ? null : displayed[focusIndex]
  const disabled = Boolean(pending || busy)
  const name = (photo: PhotoView) => members.find(member => member.id === photo.uploader_member_id)?.display_name
    ?? (demo && photo.uploader_member_id === 'photo-demo-member' ? l.demoUploader : l.unknown)
  const datedLabel = (day: number, languageCode: string) => languageCode === 'zh' ? '第' + day + '天' : 'Day ' + day

  function closeNative() {
    const dialog = activeDialog.current
    if (dialog?.open) dialog.close()
    document.documentElement.style.removeProperty(gapProperty)
    setOpened(false)
    setFocused(null)
    setConfirmId(null)
    trigger.current?.focus({ preventScroll: true })
  }

  function close() {
    const goBack = ownHistory.current && history.state?.[stateKey] === historyToken.current
    ownHistory.current = false
    closeNative()
    if (goBack) history.back()
  }

  useEffect(() => {
    function onHistory(event: PopStateEvent) {
      if (!activeDialog.current?.open || event.state?.[stateKey] === historyToken.current) return
      ownHistory.current = false
      activeDialog.current.close()
      document.documentElement.style.removeProperty(gapProperty)
      setOpened(false)
      setFocused(null)
      setConfirmId(null)
      trigger.current?.focus({ preventScroll: true })
    }
    window.addEventListener('popstate', onHistory)
    return () => {
      window.removeEventListener('popstate', onHistory)
      document.documentElement.style.removeProperty(gapProperty)
    }
  }, [])

  function open(frame: HTMLButtonElement) {
    const dialog = activeDialog.current
    if (!dialog || dialog.open) return
    trigger.current = frame
    lastOpened.current = null
    setFocused(null)
    setConfirmId(null)
    setUploadDay(dayDate)
    if (!operation.current) setDrafts([])
    setError(null)
    setSuccess(null)
    // Preserve the classic scrollbar’s space without changing viewport units
    // (root scrollbar-gutter would resize the vw-based ticket and page gutters).
    const scrollbar = Math.max(0, window.innerWidth - document.documentElement.clientWidth)
    const existingPadding = getComputedStyle(document.body).paddingInlineEnd || '0px'
    document.documentElement.style.setProperty(gapProperty, 'calc(' + existingPadding + ' + ' + scrollbar + 'px)')
    dialog.showModal()
    try {
      // Same URL keeps the hash route intact; Android/Browser Back closes the overlay.
      historyToken.current = historyId + ':' + ++historySequence.current
      history.pushState({ ...history.state, [stateKey]: historyToken.current }, '')
      ownHistory.current = true
    } catch { /* The visible close control and native Escape still work. */ }
    setOpened(true)
    closeButton.current?.focus({ preventScroll: true })
  }

  function focusAt(index: number) {
    const next = displayed[index]
    if (!next) return
    lastOpened.current = next.id
    setConfirmId(null)
    setFocused(next.id)
    window.requestAnimationFrame(() => focusFrame.current?.focus({ preventScroll: true }))
  }

  function move(distance: number) {
    if (focusIndex < 0 || displayed.length < 2) return
    const next = (focusIndex + distance + displayed.length) % displayed.length
    setConfirmId(null)
    setFocused(displayed[next].id)
    lastOpened.current = displayed[next].id
  }

  function backToGrid() {
    setFocused(null)
    setConfirmId(null)
    window.requestAnimationFrame(() => {
      const previous = lastOpened.current ? gridButton.current.get(lastOpened.current) : undefined
      ;(previous ?? closeButton.current)?.focus()
    })
  }

  function keyboard(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
    } else if (focusPhoto && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
      if (event.target instanceof HTMLElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName)) return
      event.preventDefault()
      move(event.key === 'ArrowRight' ? 1 : -1)
    }
  }

  async function perform(action: () => Promise<void>, status?: string) {
    if (operation.current) return false
    operation.current = true
    setPending(true)
    setError(null)
    setSuccess(null)
    try {
      if (!navigator.onLine && !demo) throw new Error('offline')
      await action()
      setSuccess(status ?? null)
      return true
    } catch (failure) {
      setError(failure || new Error('failed'))
      return false
    } finally {
      operation.current = false
      setPending(false)
      setProgress(null)
    }
  }

  function selectFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.currentTarget.files ?? [])]
    event.currentTarget.value = ''
    if (!files.length || !onUpload || disabled || operation.current) return
    setDrafts(files.map(file => ({ file, caption: null })))
    setError(null)
    setSuccess(null)
  }

  async function upload() {
    if (!drafts.length || !onUpload || disabled || operation.current) return
    const destination = uploadDay || dayDate
    const selection = drafts.map(draft => ({ ...draft, caption: draft.caption?.trim() || null }))
    let completed = 0
    setProgress({ done: 0, total: selection.length, phase: 'checking' })
    const ok = await perform(() => onUpload(selection, destination, status => {
      completed = status.done
      setProgress(status)
    }), destination)
    if (ok) setDrafts([])
    else if (completed > 0) setDrafts(current => current.slice(completed))
  }

  function mayRemove(photo: PhotoView) {
    return !demo && onDelete && (photo.uploader_member_id === memberId || creatorMemberId === memberId)
  }

  function actions(photo: PhotoView, index: number) {
    const position = ' ' + (index + 1)
    return <div className="trip-photo-actions">
      {demo && photo.url && <a className="trip-photo-download" href={photo.url} download={downloadName(photo, index, number)}
        aria-label={l.download + position}>{l.download}</a>}
      {onDownload && !demo && <button type="button" onClick={() => void perform(() => onDownload(photo, downloadName(photo, index, number)))}
        aria-label={l.download + position} disabled={disabled || !photo.url}>{l.download}</button>}
      {mayRemove(photo) && onDelete && <button type="button" onClick={() => setConfirmId(photo.id)}
        aria-label={l.delete + position} disabled={disabled}>{l.delete}</button>}
      {confirmId === photo.id && mayRemove(photo) && onDelete && <div role="group" aria-label={l.asking} className="trip-photo-confirm">
        <p>{l.asking}</p>
        <button type="button" disabled={disabled} onClick={() => setConfirmId(null)}>{l.cancel}</button>
        <button type="button" className="trip-photo-danger" disabled={disabled} onClick={async () => {
          if (await perform(() => onDelete(photo), 'deleted')) {
            setConfirmId(null)
            if (focused === photo.id) backToGrid()
          }
        }}>{l.confirm}</button>
      </div>}
    </div>
  }

  return <>
    <section className="photo-slots trip-photo-wall" aria-label={t('photos')}>
      {slots.map(index => {
        const photo = frames[index]
        const captionId = historyId + '-caption-' + index
        return <button className="trip-photo-frame" key={index} type="button"
          aria-label={l.openDayGallery + ' ' + (index + 1)} aria-describedby={photo?.caption ? captionId : undefined}
          data-photo-frame={photo?.id ?? ''} aria-haspopup="dialog" onClick={event => open(event.currentTarget)}>
          {photo?.url ? <img src={photo.url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} />
            : <Icon name="scraps" />}
          {photo?.caption && <span className="trip-photo-frame-caption" id={captionId}>{photo.caption}</span>}
        </button>
      })}
    </section>
    <dialog className="trip-photo-dialog" ref={activeDialog} aria-label={l.gallery} aria-modal="true"
      onCancel={event => { event.preventDefault(); close() }} onKeyDown={keyboard}>
      <div className="trip-photo-dialog-body">
        <header className="trip-photo-dialog-header">
          <div><h2>{l.gallery}</h2>{number && <p>{datedLabel(number, language)} · {dayDate}</p>}</div>
          <button type="button" ref={closeButton} className="trip-photo-close" onClick={close}
            aria-label={l.close}><span aria-hidden="true">×</span></button>
        </header>
        {opened && <>
          {!focusPhoto && <div className="trip-photo-upload">
            <p>{demo && onUpload ? l.preview : l.privacy}</p>
            {demo && !onUpload ? <div className="trip-photo-demo">
              <button type="button" disabled>{l.library}</button><p>{l.demo}</p>
            </div>
              : onUpload && <div className="trip-photo-uploader">
                <label>{l.uploadDay}<select value={uploadDay} onChange={event => setUploadDay(event.target.value)}
                  disabled={disabled || unavailable}>
                  {days.length ? days.map(day => <option value={day.date} key={day.date}>{datedLabel(day.day, language)} · {day.date}</option>)
                    : <option value={dayDate}>{dayDate}</option>}
                </select></label>
                <div className="trip-photo-upload-buttons">
                  <button type="button" onClick={() => library.current?.click()} disabled={disabled || unavailable}>{l.library}</button>
                  <button type="button" onClick={() => camera.current?.click()} disabled={disabled || unavailable}>{l.camera}</button>
                </div>
                <input ref={library} type="file" hidden accept={ORIGINAL_PHOTO_ACCEPT} multiple aria-label={l.libraryInput} onChange={selectFiles} />
                <input ref={camera} type="file" hidden accept={ORIGINAL_PHOTO_ACCEPT} capture="environment" aria-label={l.cameraInput} onChange={selectFiles} />
                {drafts.length > 0 && <form className="trip-photo-caption-form" onSubmit={event => {
                  event.preventDefault()
                  void upload()
                }}>
                  <ul>{drafts.map(({ file, caption }, index) =>
                    <li key={index}><label><span>{file.name}</span>
                      {l.caption}
                      <input type="text" aria-label={l.captionFor(file.name)} maxLength={PHOTO_CAPTION_LIMIT}
                        placeholder={l.captionHint} value={caption ?? ''} disabled={disabled}
                        onChange={event => {
                          const text = event.currentTarget.value
                          setDrafts(current => current.map((draft, i) => i === index ? { ...draft, caption: text } : draft))
                        }} />
                    </label></li>)}</ul>
                  <div className="trip-photo-upload-buttons">
                    <button type="button" disabled={disabled} onClick={() => { setDrafts([]); setError(null) }}>{l.cancel}</button>
                    <button type="submit" disabled={disabled || unavailable}>{l.upload}</button>
                  </div>
                </form>}
              </div>}
          </div>}
          {progress && <div className="trip-photo-progress" role="status">
            <span>{l[progress.phase]} · {progress.done} / {progress.total}</span>
            <progress aria-label={l[progress.phase]} max={progress.total} value={progress.done} />
          </div>}
          {error !== null && <p className="trip-photo-error" role="alert">{findError(error, l)}</p>}
          {success && <p role="status">{success === 'deleted' ? l.removed : (demo ? l.previewSaved : l.uploaded) + ' ' + success}</p>}
          {unavailable && <p role="status">{l.unavailable}</p>}
          {focusPhoto ? <section className="trip-photo-focus">
            <div className="trip-photo-focus-nav">
              <button type="button" onClick={backToGrid}>{l.back}</button>
              <button type="button" onClick={() => move(-1)} aria-label={l.prev} disabled={displayed.length < 2}>←</button>
              <span aria-live="polite">{focusIndex + 1} / {displayed.length}</span>
              <button type="button" onClick={() => move(1)} aria-label={l.next} disabled={displayed.length < 2}>→</button>
            </div>
            <div className="trip-photo-focus-image" ref={focusFrame} tabIndex={-1}
              onTouchStart={event => {
                const point = event.touches[0]
                touch.current = event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null
              }} onTouchEnd={event => {
                const from = touch.current, to = event.changedTouches[0]
                touch.current = null
                if (!from || !to) return
                const delta = to.clientX - from.x
                if (Math.abs(delta) >= 44 && Math.abs(to.clientY - from.y) < Math.abs(delta) / 1.5) move(delta < 0 ? 1 : -1)
              }} onTouchCancel={() => { touch.current = null }}>
              {focusPhoto.url ? <img src={focusPhoto.url} alt={l.photo + ' ' + (focusIndex + 1)} referrerPolicy="no-referrer" draggable={false} />
                : <p>{l.missing}</p>}
            </div>
            {focusPhoto.caption && <p className="trip-photo-caption">{focusPhoto.caption}</p>}
            <p className="trip-photo-uploader-name">{l.uploader}: {name(focusPhoto)}</p>
            {actions(focusPhoto, focusIndex)}
          </section> : displayed.length ? <ul className="trip-photo-grid">
            {displayed.map((photo, index) => <li key={photo.id}>
              <button className="trip-photo-thumbnail" type="button" onClick={() => focusAt(index)}
                aria-label={l.openPhoto + ' ' + (index + 1)} ref={element => {
                  if (element) gridButton.current.set(photo.id, element)
                  else gridButton.current.delete(photo.id)
                }}>
                {photo.url ? <img src={photo.url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} />
                  : <span>{l.missing}</span>}
              </button>
              <p className="trip-photo-uploader-name"><span>{l.uploader}: </span><span>{name(photo)}</span></p>
              {actions(photo, index)}
            </li>)}
          </ul> : !unavailable && <p className="trip-photo-empty">{busy ? l.working : l.empty}</p>}
        </>}
      </div>
    </dialog>
  </>
}

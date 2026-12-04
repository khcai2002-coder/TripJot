import { useEffect, useId, useRef, useState } from 'react'
import { useT } from '../../i18n/Language'
import { loadPhotoRange } from '../api'
import { dayTabs } from '../dates'
import { demoPhotos } from '../photos/PhotoGallery'
import { readArrangementPhotos } from '../photos/arrangementPhotos'
import type { MemoryTrip } from './MemoryVideoAction'
import { memoryCopy } from './memoryCopy'
import { collectMemoryPhotos, defaultVideoOrientation, defaultVideoPreset, type VideoOrientation, type VideoPreset, limitPhotos, movePhoto, safeVideoName, slideLength, togglePhoto, type MemoryPhoto } from './memoryModel'
import './memory-video.css'

type Locale = 'zh' | 'en'

async function readPhotos(trip: MemoryTrip, language: Locale) {
  if (trip.demo) return collectMemoryPhotos(
    dayTabs(trip.start, trip.end).flatMap(({ date }) => demoPhotos(date, trip.start, language)),
    trip.items, trip.demoAttachments?.byItem ?? {},
  )
  if (!trip.groupId) return []
  const [wall, attachments] = await Promise.all([
    loadPhotoRange(trip.groupId, trip.start, trip.end),
    readArrangementPhotos(trip.groupId),
  ])
  return collectMemoryPhotos(wall, trip.items, attachments.byItem)
    .filter(photo => photo.date >= trip.start && photo.date <= trip.end)
}

export default function MemoryVideoDialog({ onClose, ...tripProps }: MemoryTrip & { onClose: () => void }) {
  const { language } = useT()
  const t = memoryCopy[language]
  const dialog = useRef<HTMLDialogElement>(null)
  const download = useRef<HTMLAnchorElement>(null)
  const heading = useId()
  const [trip] = useState(tripProps)
  const [photoBank, setPhotoBank] = useState<MemoryPhoto[]>()
  const [ids, setIds] = useState<string[]>([])
  const [loadError, setLoadError] = useState(false)
  const [revision, retry] = useState(0)
  const [percent, setPercent] = useState<number>()
  const [preset, setPreset] = useState<VideoPreset>(defaultVideoPreset)
  const [orientation, setOrientation] = useState<VideoOrientation>(defaultVideoOrientation)
  const [error, setError] = useState<'unsupported' | 'unsupported4k' | 'failed'>()
  const [result, setResult] = useState<string>()
  const request = useRef<AbortController | null>(null)
  const resultUrl = useRef<string | undefined>(undefined)
  useEffect(() => {
    dialog.current?.showModal()
    return () => {
      request.current?.abort()
      if (resultUrl.current) URL.revokeObjectURL(resultUrl.current)
    }
  }, [])
  useEffect(() => {
    let active = true
    void readPhotos(trip, language).then(photos => {
      if (active) setPhotoBank(photos)
    }, () => { if (active) setLoadError(true) })
    return () => { active = false }
  }, [trip, language, revision])

  useEffect(() => { if (result) download.current?.focus() }, [result])

  function close() {
    dialog.current?.close()
    onClose()
  }

  function clearResult() {
    if (resultUrl.current) URL.revokeObjectURL(resultUrl.current)
    resultUrl.current = undefined
    setResult(undefined)
  }

  function edit(next: string[]) {
    setIds(next)
    setError(undefined)
    clearResult()
  }

  async function generate() {
    if (!ids.length || request.current) return
    const ctrl = new AbortController()
    request.current = ctrl
    setPercent(0)
    setError(undefined)
    clearResult()
    try {
      const [{ makeMemoryVideo }, fresh] = await Promise.all([
        import('./makeMemoryVideo'),
        // Mint fresh short-lived Storage URLs, even if the picker has sat idle.
        trip.demo ? photoBank ?? [] : readPhotos(trip, language),
      ])
      const chosen = ids.map(id => fresh.find(photo => photo.id === id))
      if (chosen.some(photo => !photo)) throw new Error('photo')
      const clips = chosen.filter((photo): photo is MemoryPhoto => !!photo)
      const blob = await makeMemoryVideo(clips, trip.title, t.label, ctrl.signal, setPercent, preset, orientation)
      if (!ctrl.signal.aborted) {
        const url = URL.createObjectURL(blob)
        resultUrl.current = url
        setResult(url)
      }
    } catch (cause) {
      if (!ctrl.signal.aborted) setError(cause instanceof Error && cause.message === 'unsupported' ? (preset === '4k' ? 'unsupported4k' : 'unsupported') : 'failed')
    } finally {
      if (request.current === ctrl) {
        request.current = null
        setPercent(undefined)
      }
    }
  }

  const photos = photoBank ?? []
  const byId = new Map(photos.map(photo => [photo.id, photo]))
  const selected = ids.map(id => byId.get(id)).filter((photo): photo is MemoryPhoto => !!photo)
  const busy = percent !== undefined
  const labelFor = (photo: MemoryPhoto, index: number) => t.photoLabel.replace('{n}', String(index + 1)).replace('{date}', photo.date) + (photo.caption ? ' · ' + photo.caption : '')
  const photoIndexes = new Map(photos.map((photo, index) => [photo.id, index]))

  return <dialog ref={dialog} className="memory-dialog" aria-labelledby={heading}
    onCancel={event => { event.preventDefault(); close() }}>
    <header className="memory-header">
      <h2 id={heading}>{t.open}</h2>
      <button autoFocus type="button" className="pill" onClick={close}>{t.close}</button>
    </header>
    <p>{t.intro}</p>
    <p className="memory-template">{t.template}</p>
    {result && <section className="memory-result">
      <p role="status">{t.ready}</p>
      <video className={orientation === 'landscape' ? 'memory-landscape' : undefined} controls playsInline preload="metadata" src={result} aria-label={t.video} />
      <a ref={download} className="pill memory-primary" download={safeVideoName(trip.title)} href={result}>{t.download}</a>
    </section>}
    {loadError ? <><p role="alert">{t.unavailable}</p>
      <button className="pill" type="button" onClick={() => { setLoadError(false); retry(n => n + 1) }}>{t.retry}</button></>
      : photoBank === undefined ? <p role="status">{t.loading}</p>
      : !photos.length ? <p>{t.empty}</p>
      : <>
        <fieldset className="memory-photos" disabled={busy}>
          <legend>{t.gallery}</legend>
          <div className="memory-grid">{photos.map((photo, index) => {
            const order = ids.indexOf(photo.id)
            return <button type="button" key={photo.id} aria-pressed={order >= 0} aria-label={labelFor(photo, index)}
              disabled={order < 0 && ids.length >= limitPhotos} onClick={() => edit(togglePhoto(ids, photo.id))}>
              <img src={photo.url} alt="" loading="lazy" referrerPolicy="no-referrer" />
              {order >= 0 && <span className="memory-number" aria-hidden="true">{order + 1}</span>}
            </button>
          })}</div>
        </fieldset>
        {ids.length === limitPhotos && <p>{t.cap}</p>}
        {selected.length > 0 && <section className="memory-order" aria-label={t.order}>
          <h3>{t.order}</h3>
          <ol>{selected.map((photo, index) => {
            const caption = labelFor(photo, photoIndexes.get(photo.id) ?? index)
            return <li key={photo.id}>
              <span>{caption}</span>
              <button className="pill" type="button" disabled={busy || index === 0} aria-label={t.moveUp + ' · ' + caption}
                onClick={() => edit(movePhoto(ids, index, -1))}>↑</button>
              <button className="pill" type="button" disabled={busy || index === selected.length - 1} aria-label={t.moveDown + ' · ' + caption}
                onClick={() => edit(movePhoto(ids, index, 1))}>↓</button>
            </li>
          })}</ol>
        </section>}
        <div className="memory-actions">
          <div className="memory-export-settings">
            <label className="memory-quality">{t.quality}
              <select value={preset} disabled={busy} onChange={event => {
                setPreset(event.target.value === '4k' ? '4k' : '1080p')
                setError(undefined)
                clearResult()
              }}>
                <option value="1080p">{t.quality1080}</option>
                <option value="4k">{t.quality4k}</option>
              </select>
            </label>
            <label className="memory-quality">{t.orientation}
              <select value={orientation} disabled={busy} onChange={event => {
                setOrientation(event.target.value === 'landscape' ? 'landscape' : 'portrait')
                setError(undefined)
                clearResult()
              }}>
                <option value="portrait">{t.portrait}</option>
                <option value="landscape">{t.landscape}</option>
              </select>
            </label>
          </div>
          {preset === '4k' && <p className="memory-quality-note">{t.qualityNote}</p>}
          <p>{ids.length ? t.selected.replace('{n}', String(ids.length)).replace('{max}', String(limitPhotos)).replace('{seconds}', String(Math.round(slideLength(ids.length) * ids.length))) : t.pick}</p>
          {busy ? <>
            <progress aria-label={t.generating} value={percent} max={100} />
            <button type="button" className="pill" onClick={() => request.current?.abort()}>{t.cancel}</button>
          </> : <button type="button" className="pill memory-primary" disabled={!selected.length} onClick={() => void generate()}>{t.generate}</button>}
          {error && <p role="alert">{t[error]}</p>}
        </div>
      </>}
  </dialog>
}

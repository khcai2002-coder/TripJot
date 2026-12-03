import { useId, useRef, useState, type TouchEvent } from 'react'
import { useT } from '../../i18n/Language'
import type { ArrangementPhoto } from './arrangementPhotos'
import './arrangement-photos.css'

export function ArrangementPhotoStack({ title, photos }: { title: string; photos: readonly ArrangementPhoto[] }) {
  const { language } = useT()
  const zh = language === 'zh'
  const [position, setPosition] = useState(0)
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const gesture = useRef<{ x: number; y: number } | null>(null)
  const swiped = useRef(false)
  const headingId = useId()
  const total = photos.length
  const current = position % total || 0
  if (!total) return null

  const count = (current + 1) + ' / ' + total
  const openLabel = zh ? '放大照片：' + title + '（' + count + '）' : 'Enlarge photo: ' + title + ' (' + count + ')'
  const photoLabel = zh ? title + '：照片 ' + count : title + ': photo ' + count
  const previous = zh ? '上一张安排照片' : 'Previous arrangement photo'
  const next = zh ? '下一张安排照片' : 'Next arrangement photo'
  const close = zh ? '关闭安排照片' : 'Close arrangement photo'
  function move(step: number) {
    if (total > 1) setPosition(value => ((value % total) + step + total) % total)
  }
  function touchStart(event: TouchEvent) {
    swiped.current = false
    const point = event.touches[0]
    gesture.current = event.touches.length === 1 && point ? { x: point.clientX, y: point.clientY } : null
  }
  function touchEnd(event: TouchEvent) {
    const from = gesture.current
    gesture.current = null
    const to = event.changedTouches[0]
    if (total > 1 && from && to) {
      const dx = to.clientX - from.x
      if (Math.abs(dx) >= 28 && Math.abs(dx) > Math.abs(to.clientY - from.y) * 1.25) {
        swiped.current = true
        move(dx < 0 ? 1 : -1)
      }
    }
  }

  return <div className="arrangement-photos">
    <button ref={trigger} type="button" className="arrangement-photo-stack" data-multiple={total > 1}
      aria-label={openLabel} aria-haspopup="dialog"
      onTouchStart={touchStart} onTouchEnd={touchEnd} onTouchCancel={() => { gesture.current = null }}
      onClick={event => {
        if (swiped.current && event.detail > 0) { swiped.current = false; return }
        const native = dialog.current
        if (native && !native.open) {
          native.toggleAttribute('data-preserve-gutter', window.innerWidth > document.documentElement.clientWidth)
          native.showModal()
        }
        closeButton.current?.focus({ preventScroll: true })
      }}
      onKeyDown={event => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault()
          move(event.key === 'ArrowRight' ? 1 : -1)
        }
      }}>
      {Array.from({ length: Math.min(3, total) }, (_, offset) => {
        const photo = photos[(current + offset) % total]
        return <img key={photo.id} className={'arrangement-photo-layer arrangement-photo-layer-' + offset}
          src={photo.url} alt="" loading="lazy" decoding="async" draggable={false} />
      })}
      {total > 1 && <span className="arrangement-photo-counter" aria-hidden="true">{count}</span>}
    </button>
    <dialog ref={dialog} className="arrangement-photo-dialog" aria-labelledby={headingId}
      onClose={() => trigger.current?.focus({ preventScroll: true })}
      onClick={event => { if (event.currentTarget === event.target) dialog.current?.close() }}
      onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); dialog.current?.close(); trigger.current?.focus({ preventScroll: true }) }
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault()
          move(event.key === 'ArrowRight' ? 1 : -1)
        }
      }}>
      <div className="arrangement-photo-dialog-inner">
        <header><h3 id={headingId}>{title}</h3>
          <button ref={closeButton} type="button" aria-label={close} onClick={() => dialog.current?.close()}>×</button>
        </header>
        <img className="arrangement-photo-full" src={photos[current].url} alt={photoLabel} decoding="async"
          onTouchStart={touchStart} onTouchEnd={touchEnd} onTouchCancel={() => { gesture.current = null }} />
        {total > 1 && <div className="arrangement-photo-controls">
          <button type="button" aria-label={previous} onClick={() => move(-1)}>‹</button>
          <span aria-live="polite">{count}</span>
          <button type="button" aria-label={next} onClick={() => move(1)}>›</button>
        </div>}
      </div>
    </dialog>
  </div>
}

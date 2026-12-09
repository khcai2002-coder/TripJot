import { useId, useRef, useState, type TouchEvent } from 'react'
import { useT, type Language } from '../../i18n/Language'
import type { ArrangementPhoto } from './arrangementPhotos'
import './arrangement-photos.css'

const copy: Record<Language, {
  open: (title: string, count: string) => string
  photo: (title: string, count: string) => string
  previous: string
  next: string
  close: string
}> = {
  zh: {
    open: (title, count) => `放大照片：${title}（${count}）`,
    photo: (title, count) => `${title}：照片 ${count}`,
    previous: '上一张安排照片',
    next: '下一张安排照片',
    close: '关闭安排照片',
  },
  'zh-TW': {
    open: (title, count) => `放大照片：${title}（${count}）`,
    photo: (title, count) => `${title}：照片 ${count}`,
    previous: '上一張安排照片',
    next: '下一張安排照片',
    close: '關閉安排照片',
  },
  en: {
    open: (title, count) => `Enlarge photo: ${title} (${count})`,
    photo: (title, count) => `${title}: photo ${count}`,
    previous: 'Previous arrangement photo',
    next: 'Next arrangement photo',
    close: 'Close arrangement photo',
  },
  ja: {
    open: (title, count) => `写真を拡大：${title}（${count}）`,
    photo: (title, count) => `${title}：写真 ${count}`,
    previous: '前の予定写真',
    next: '次の予定写真',
    close: '予定写真を閉じる',
  },
  ko: {
    open: (title, count) => `사진 확대: ${title} (${count})`,
    photo: (title, count) => `${title}: 사진 ${count}`,
    previous: '이전 일정 사진',
    next: '다음 일정 사진',
    close: '일정 사진 닫기',
  },
  ms: {
    open: (title, count) => `Besarkan foto: ${title} (${count})`,
    photo: (title, count) => `${title}: foto ${count}`,
    previous: 'Foto susunan sebelumnya',
    next: 'Foto susunan seterusnya',
    close: 'Tutup foto susunan',
  },
}

export function ArrangementPhotoStack({ title, photos }: { title: string; photos: readonly ArrangementPhoto[] }) {
  const { language } = useT()
  const l = copy[language]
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
  const openLabel = l.open(title, count)
  const photoLabel = l.photo(title, count)
  const previous = l.previous
  const next = l.next
  const close = l.close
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

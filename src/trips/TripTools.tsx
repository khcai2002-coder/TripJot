import { useEffect, useId, useRef, useState } from 'react'
import { useT, type Language } from '../i18n/Language'
import type { DiscussionSnapshot } from './phase4'
import { dueReminders } from './DirectTripLists'
import './trip-tools.css'

const copy: Record<Language, {
  bell: string; due: string; dueOne: string; none: string
  more: string; reopenTitle: string; cancel: string; reopenInfo: string
}> = {
  zh: {
    bell: '站内提醒', due: '{n} 条提醒已到时间', dueOne: '1 条提醒已到时间', none: '暂时没有到时间的提醒',
    more: '更多操作', reopenTitle: '重新开始规划？', cancel: '取消',
    reopenInfo: '行程会回到规划阶段，之后需要重新确认行程。已有的提议、投票和待办都会保留。',
  },
  'zh-TW': {
    bell: '站內提醒', due: '{n} 則提醒已到時間', dueOne: '1 則提醒已到時間', none: '暫時沒有到時間的提醒',
    more: '更多操作', reopenTitle: '重新開始規劃？', cancel: '取消',
    reopenInfo: '行程會回到規劃階段，之後需要重新確認行程。已有的提議、投票和待辦都會保留。',
  },
  en: {
    bell: 'In-site reminders', due: '{n} reminders due', dueOne: '1 reminder due', none: 'No reminders due',
    more: 'More actions', reopenTitle: 'Reopen planning?', cancel: 'Cancel',
    reopenInfo: 'The trip goes back to planning and will need to be confirmed again. Existing proposals, votes and to-dos are kept.',
  },
  ja: {
    bell: 'サイト内リマインダー', due: '{n} 件のリマインダーが期限です', dueOne: '1 件のリマインダーが期限です', none: '期限のリマインダーはありません',
    more: 'その他の操作', reopenTitle: '計画をやり直しますか？', cancel: 'キャンセル',
    reopenInfo: '旅行は計画段階に戻り、再度確定が必要になります。既存の提案、投票、チェックリストはそのまま残ります。',
  },
  ko: {
    bell: '사이트 내 알림', due: '도래한 알림 {n}건', dueOne: '도래한 알림 1건', none: '도래한 알림이 없습니다',
    more: '더보기', reopenTitle: '계획을 다시 열까요?', cancel: '취소',
    reopenInfo: '여행이 계획 단계로 돌아가며 나중에 다시 확정해야 합니다. 기존 제안, 투표, 체크리스트는 유지됩니다.',
  },
  ms: {
    bell: 'Peringatan dalam laman', due: '{n} peringatan telah tiba', dueOne: '1 peringatan telah tiba', none: 'Tiada peringatan tiba',
    more: 'Lagi tindakan', reopenTitle: 'Buka semula perancangan?', cancel: 'Batal',
    reopenInfo: 'Perjalanan akan kembali ke peringkat perancangan dan perlu disahkan semula. Cadangan, undian dan senarai semak sedia ada dikekalkan.',
  },
}

function openDialog(dialog: HTMLDialogElement | null) {
  if (!dialog) return
  if (typeof dialog.showModal === 'function') dialog.showModal()
  else dialog.setAttribute('open', '')
}

function closeDialog(dialog: HTMLDialogElement | null) {
  if (!dialog) return
  if (typeof dialog.close === 'function') dialog.close()
  else dialog.removeAttribute('open')
}

/** Bell for reminders that are due now; reminders stay in-site only (no push). */
export function ReminderBell({ snapshot, onOpen }: { snapshot: DiscussionSnapshot; onOpen: () => void }) {
  const { language } = useT()
  const l = copy[language]
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const refresh = () => setNow(Date.now())
    const timer = window.setInterval(refresh, 30_000)
    window.addEventListener('focus', refresh)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [])
  if (!snapshot.reminders) return null
  const count = dueReminders(snapshot, now).length
  const label = l.bell + ' · ' + (count === 1 ? l.dueOne : count ? l.due.replace('{n}', String(count)) : l.none)
  return <button type="button" className={'trip-tool trip-bell' + (count ? ' trip-bell-due' : '')} aria-label={label} title={label} onClick={onOpen}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0" /></svg>
    {count > 0 && <span className="trip-bell-count" aria-hidden="true">{count > 9 ? '9+' : count}</span>}
  </button>
}

/** Quiet "more" menu. Reopen planning stays available but asks first. */
export function TripMenu({ reopenLabel, onReopen, disabled = false }: {
  reopenLabel: string; onReopen: () => void; disabled?: boolean
}) {
  const { language } = useT()
  const l = copy[language]
  const menuId = useId()
  const titleId = useId()
  const infoId = useId()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); trigger.current?.focus() } }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key) }
  }, [open])

  return <div className="trip-menu" ref={root}>
    <button ref={trigger} type="button" className="trip-tool" aria-label={l.more} title={l.more}
      aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined} onClick={() => setOpen(!open)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" /></svg>
    </button>
    {open && <div className="trip-menu-list" role="menu" id={menuId} aria-label={l.more}
      tabIndex={disabled ? -1 : undefined} ref={node => { if (disabled) node?.focus() }}>
      <button type="button" role="menuitem" autoFocus={!disabled} aria-disabled={disabled || undefined} disabled={disabled} onClick={() => {
        setOpen(false)
        openDialog(dialog.current)
      }}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 3-6.2M4 4v4h4" /></svg>{reopenLabel}
      </button>
    </div>}
    <dialog ref={dialog} className="trip-confirm" aria-labelledby={titleId} aria-describedby={infoId}
      onClose={() => trigger.current?.focus()}>
      <h2 id={titleId}>{l.reopenTitle}</h2>
      <p id={infoId}>{l.reopenInfo}</p>
      <div className="trip-confirm-buttons">
        <button type="button" className="pill" autoFocus onClick={() => closeDialog(dialog.current)}>{l.cancel}</button>
        <button type="button" className="pill trip-confirm-go" disabled={disabled} onClick={() => {
          closeDialog(dialog.current)
          onReopen()
        }}>{reopenLabel}</button>
      </div>
    </dialog>
  </div>
}

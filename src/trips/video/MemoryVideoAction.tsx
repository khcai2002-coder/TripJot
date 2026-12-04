import { lazy, Suspense, useRef, useState } from 'react'
import { useT } from '../../i18n/Language'
import type { Phase4Item } from '../phase4'
import type { ArrangementPhotoIndex } from '../photos/useArrangementPhotos'
import { memoryCopy } from './memoryCopy'

const Dialog = lazy(() => import('./MemoryVideoDialog'))

export type MemoryTrip = {
  title: string
  start: string
  end: string
  demo: boolean
  groupId?: string
  items: Phase4Item[]
  demoAttachments?: ArrangementPhotoIndex
}

export function MemoryVideoAction(props: MemoryTrip) {
  const { language } = useT()
  const t = memoryCopy[language]
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  return <>
    <button ref={trigger} type="button" className="pill trip-history-back" onClick={() => setOpen(true)}>{t.open}</button>
    {open && <Suspense fallback={<p role="status">{t.loading}</p>}>
      <Dialog {...props} onClose={() => {
        setOpen(false)
        trigger.current?.focus()
      }} />
    </Suspense>}
  </>
}

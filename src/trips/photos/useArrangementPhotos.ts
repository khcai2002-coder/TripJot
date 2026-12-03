import { useEffect, useState } from 'react'
import type { DiscussionSnapshot } from '../phase4'
import { readArrangementPhotos } from './arrangementPhotos'

export type ArrangementPhotoIndex = Awaited<ReturnType<typeof readArrangementPhotos>>

export function useArrangementPhotos(group: string | undefined, snapshot: DiscussionSnapshot | undefined) {
  const [result, setResult] = useState<{ group: string; data: ArrangementPhotoIndex }>()
  useEffect(() => {
    if (!group || !snapshot) return
    let current = true
    let revision = 0
    const groupId = group
    async function read() {
      const sequence = ++revision
      try {
        const data = await readArrangementPhotos(groupId)
        if (current && sequence === revision) setResult({ group: groupId, data })
      } catch {
        // Link-only builds and older Supabase installations still render the itinerary.
      }
    }
    const refreshWhenVisible = () => { if (document.visibilityState === 'visible') void read() }
    void read()
    const timer = window.setInterval(refreshWhenVisible, 240_000)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      current = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [group, snapshot])
  return result?.group === group ? result?.data : undefined
}

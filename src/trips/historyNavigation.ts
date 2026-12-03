import { useLocation, useSearchParams } from 'react-router'

const historyParam = 'tab'
const historyValue = 'history'
const groupPath = /^\/groups\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i

export function useHistoryTab() {
  const [params, setParams] = useSearchParams()
  const open = params.get(historyParam) === historyValue
  return {
    open,
    setOpen(next: boolean) {
      if (next === open) return
      const updated = new URLSearchParams(params)
      if (next) updated.set(historyParam, historyValue)
      else updated.delete(historyParam)
      setParams(updated, { replace: true })
    },
  }
}

export function useArchiveBack(fallback: string) {
  const { state } = useLocation()
  const from: unknown = state?.historyFrom
  const valid = typeof from === 'string' && (fallback === '/demo' ? from === '/demo' : groupPath.test(from))
  return (valid ? from : fallback) + '?tab=history'
}

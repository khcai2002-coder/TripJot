import { Fragment, type ReactNode } from 'react'
import './arrangement-note.css'

// Stop at whitespace, markup delimiters, and common full-width punctuation
// that separates an address from the rest of a copied share message.
const address = /https?:\/\/[^\s<>"'\x60\\，。！？；：、（）【】《》「」『』［］｛｝“”‘’]+/gi
const closingPairs: Readonly<Record<string, string>> = { ')': '(', ']': '[', '}': '{' }

function splitEnd(candidate: string) {
  let end = candidate.length
  let tail = candidate.at(-1)
  while (tail) {
    const opener = closingPairs[tail]
    if (!/[.,!?;:]/.test(tail) &&
        (!opener || candidate.slice(0, end).split(tail).length <= candidate.slice(0, end).split(opener).length)) break
    tail = candidate[--end - 1]
  }
  return candidate.slice(0, end)
}

function webAddress(text: string) {
  try {
    const url = new URL(text)
    if ((url.protocol === 'https:' || url.protocol === 'http:') && url.hostname && !url.username && !url.password) return url.href
  } catch {
    // A malformed or unfinished URL is just text.
  }
  return null
}

export function ArrangementNote({ body, className }: { body: string; className: string }) {
  const segments: ReactNode[] = []
  let cursor = 0
  for (const match of body.matchAll(address)) {
    const start = match.index
    const visible = splitEnd(match[0])
    const href = webAddress(visible)
    if (!href) continue
    if (cursor < start) segments.push(<Fragment key={cursor}>{body.slice(cursor, start)}</Fragment>)
    segments.push(<a key={'link-' + start} href={href} target="_blank" rel="noopener noreferrer">{visible}</a>)
    cursor = start + visible.length
  }
  if (cursor < body.length) segments.push(<Fragment key={cursor}>{body.slice(cursor)}</Fragment>)
  return <p className={className + ' arrangement-note'}>{segments}</p>
}

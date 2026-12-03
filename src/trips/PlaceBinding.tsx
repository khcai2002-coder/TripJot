import { useCallback, useEffect, useRef, useState } from 'react'
import { useT } from '../i18n/Language'
import { type Coordinates, validCoordinates } from './map4b'

const labels = {
  zh: { search: '搜索地点', recent: '正在搜索…', matches: '匹配地点',
    noResults: '没找到匹配地点。可以保留输入的地名并提交。', failed: '暂时无法搜索。仍可保留地名并提交。',
    about: '搜索由 Photon 提供。选中结果不会改动你输入的地名。',
    demo: '示例只搜索内置的葡萄牙地点。', clear: '更换搜索结果', bound: '已在地图上定位' },
  en: { search: 'Search places', recent: 'Searching…', matches: 'Matching places',
    noResults: 'No matches. You can still submit the place name you typed.', failed: 'Search is unavailable. You can still submit the place name.',
    about: 'Place search is powered by Photon. Choosing a result does not change what you typed.',
    demo: 'This demo searches a built-in list of places in Portugal.', clear: 'Choose a different match', bound: 'Place located on the map' },
}

const demoPlaces: { zh: string; en: string; local?: string; point: Coordinates }[] = [
  { zh: '里斯本', en: 'Lisbon', local: 'Lisboa', point: [-9.140, 38.722] },
  { zh: '贝伦塔', en: 'Belém Tower', local: 'Torre de Belém', point: [-9.216, 38.691] },
  { zh: '辛特拉', en: 'Sintra', point: [-9.385, 38.797] },
  { zh: '卡斯凯什', en: 'Cascais', point: [-9.422, 38.698] },
  { zh: '罗卡角', en: 'Cabo da Roca', point: [-9.500, 38.780] },
  { zh: '奥比杜什', en: 'Óbidos', point: [-9.157, 39.360] },
  { zh: '纳扎雷', en: 'Nazaré', point: [-9.070, 39.601] },
  { zh: '科英布拉', en: 'Coimbra', point: [-8.428, 40.205] },
  { zh: '波尔图', en: 'Porto', point: [-8.611, 41.150] },
]
const normalize = (text: string) => text.normalize('NFD').replace(/\p{Mark}/gu, '').toLowerCase()
const canSearch = (text: string) => text.length >= 3 || /^\p{Script=Han}{2}$/u.test(text)

type Match = { label: string; point: Coordinates }
type Feature = { geometry?: { type?: string; coordinates?: unknown[] }; properties?: Record<string, unknown> }
let running = false
let lastStarted = -Infinity
let backoffUntil = -Infinity
const interval = 1100
const finished = new Map<string, Match[]>()
async function findPlaces(query: string, lang: string, signal: AbortSignal): Promise<Match[]> {
  const key = lang + ':' + query
  const cached = finished.get(key)
  if (cached) return cached
  if (running || Date.now() - lastStarted < interval || Date.now() < backoffUntil) throw new Error('Please retry in a moment')
  running = true
  lastStarted = Date.now()
  try {
    const url = new URL('https://photon.komoot.io/api/')
    url.search = new URLSearchParams({ q: query, limit: '5', ...(lang === 'en' ? { lang } : {}) }).toString()
    const response = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin' })
    if (response.status === 429) {
      const retry = response.headers.get('retry-after')
      const after = retry && /^\d+$/.test(retry) ? +retry * 1000 : retry ? Date.parse(retry) - Date.now() : 0
      backoffUntil = Date.now() + Math.max(30_000, Number.isFinite(after) ? after : 0)
    }
    if (!response.ok) throw new Error('Search unavailable')
    const payload = await response.json() as { features?: Feature[] }
    const matches = (Array.isArray(payload.features) ? payload.features : []).flatMap(feature => {
      const [lng, lat] = feature.geometry?.coordinates ?? []
      const point = feature.geometry?.type === 'Point' ? validCoordinates(lng, lat) : null
      const p = feature.properties ?? {}
      const label = [...new Set([p.name, p.city, p.state, p.country].filter((x): x is string => typeof x === 'string' && !!x))].join(', ')
      return point && label ? [{ label, point }] : []
    })
    if (finished.size > 30) finished.delete(finished.keys().next().value ?? '')
    finished.set(key, matches)
    return matches
  } finally { running = false }
}

export function PlaceBinding({ title, coordinates, onChoose, demo = false }: { title: string; coordinates: Coordinates | null;
  onChoose: (point: Coordinates | null) => void; demo?: boolean }) {
  const { language } = useT()
  const l = labels[language]
  const clean = title.trim()
  const [result, setResult] = useState<{ query: string; state: 'busy' | 'ready' | 'error'; matches: Match[] }>()
  const current = result?.query === clean ? result : undefined
  const queued = useRef<{ timeout: ReturnType<typeof setTimeout>; controller: AbortController }>(undefined)

  const lastTyped = useRef(clean)
  const cancel = useCallback(() => {
    if (!queued.current) return
    clearTimeout(queued.current.timeout)
    queued.current.controller.abort()
    queued.current = undefined
  }, [])

  const search = useCallback(() => {
    if (!canSearch(clean)) return
    cancel()
    if (demo) {
      const query = normalize(clean)
      const matches = demoPlaces.filter(place => [place.zh, place.en, place.local ?? ''].some(name => normalize(name).includes(query)))
        .map(place => ({ label: place[language], point: place.point }))
      setResult({ query: clean, state: 'ready', matches })
      return
    }
    if (Date.now() < backoffUntil) {
      setResult({ query: clean, state: 'error', matches: [] })
      return
    }
    setResult({ query: clean, state: 'busy', matches: [] })
    const controller = new AbortController()
    // Respect the service-wide mode: a single request, no periodic retry or bulk traffic.
    const delay = Math.max(800, lastStarted + interval + 10 - Date.now())
    queued.current = { controller, timeout: setTimeout(() => {
      const abort = setTimeout(() => controller.abort('timeout'), 4500)
      findPlaces(clean, language, controller.signal).then(matches => {
        if (!controller.signal.aborted) setResult({ query: clean, state: 'ready', matches })
      }).catch(() => {
        if (!controller.signal.aborted || controller.signal.reason === 'timeout') {
          setResult({ query: clean, state: 'error', matches: [] })
        }
      }).finally(() => clearTimeout(abort))
    }, delay) }
  }, [cancel, clean, demo, language])

  useEffect(() => {
    if (lastTyped.current !== clean) {
      lastTyped.current = clean
      search()
    }
    return cancel
  }, [cancel, clean, search])

  function select(point: Coordinates) {
    cancel()
    onChoose(point)
    setResult(undefined)
  }

  if (!clean) return null
  return <div className="place-binding discussion-span">
    <p className="discussion-meta">{demo ? l.demo : l.about}</p>
    {!coordinates && <button className="route-map-button" type="button" disabled={!canSearch(clean) || current?.state === 'busy'}
      onClick={search}>{l.search}</button>}
    {!coordinates && current?.state === 'busy' && <p role="status">{l.recent}</p>}
    {!coordinates && current?.state === 'error' && <p role="status">{l.failed}</p>}
    {!demo && !coordinates && current?.state === 'ready' && current.matches.length > 0 && <div className="route-map-attribution">
      <a href="https://github.com/komoot/photon" rel="noreferrer">Photon</a>
      <a href="https://www.openstreetmap.org/copyright" rel="noreferrer">© OpenStreetMap</a></div>}
    {!coordinates && current?.state === 'ready' && (current.matches.length > 0 ? <ul aria-label={l.matches}>{current.matches.map(({ label, point }, i) =>
      <li key={i}><button type="button" className="route-map-button" onClick={() => select(point)}>{label}</button></li>)}</ul>
      : <p role="status">{l.noResults}</p>)}
    {coordinates && <div><p role="status">{l.bound}</p>
      <button className="route-map-button" type="button" onClick={() => { onChoose(null); search() }}>{l.clear}</button></div>}
  </div>
}

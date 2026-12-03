import { useCallback, useEffect, useRef, useState } from 'react'
import { useT } from '../i18n/Language'
import { type Coordinates, validCoordinates } from './map4b'
import { RouteMap } from './RouteMap'

const labels = {
  zh: { search: '查询地点坐标', recent: '正在查询…', matches: '匹配地点', noResults: '没有匹配结果，可以在地图上放置图钉。',
    failed: '地点查询暂不可用，可以手动放置图钉。', about: '输入至少 3 个字符后，地址搜索会发送到 Photon；不会改变你输入的名称。', demo: '示例不发送地点名称。你可以在地图上放置图钉或输入坐标。',
    pin: '在地图上放置图钉', dismiss: '关闭图钉地图', latitude: '纬度', longitude: '经度', bind: '绑定坐标', clear: '清除坐标',
    bound: '已绑定坐标', invalid: '请输入有效的经纬度。' },
  en: { search: 'Search place coordinates', recent: 'Searching…', matches: 'Matching places', noResults: 'No matches. You can drop a map pin.',
    failed: 'Search is unavailable. You can drop a map pin manually.', about: 'Typing at least 3 characters sends a place search to Photon after a pause. Your original name is kept.', demo: 'Demo place names are not sent. You can drop a map pin or enter coordinates.',
    pin: 'Drop a map pin', dismiss: 'Close pin map', latitude: 'Latitude', longitude: 'Longitude', bind: 'Bind coordinates', clear: 'Clear coordinates',
    bound: 'Coordinates linked', invalid: 'Enter valid latitude and longitude.' },
}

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

export function PlaceBinding({ title, country, coordinates, onChoose, demo = false }: { title: string; country: string; coordinates: Coordinates | null;
  onChoose: (point: Coordinates | null) => void; demo?: boolean }) {
  const { language } = useT()
  const l = labels[language]
  const [open, setOpen] = useState(false)
  const [latitude, setLat] = useState('')
  const [longitude, setLng] = useState('')
  const [invalid, setInvalid] = useState(false)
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
    if (demo || clean.length < 3) return
    cancel()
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
    setInvalid(false)
    setOpen(false)
  }

  return <div className="place-binding discussion-span">
    <p>{demo ? l.demo : l.about}</p>
    {!demo && <button className="route-map-button" type="button" disabled={clean.length < 3 || current?.state === 'busy'} onClick={search}>{l.search}</button>}
    {current?.state === 'busy' && <p role="status">{l.recent}</p>}
    {current?.state === 'error' && <p role="status">{l.failed}</p>}
    {current?.state === 'ready' && <div className="route-map-attribution"><a href="https://github.com/komoot/photon" rel="noreferrer">Photon</a>
      <a href="https://www.openstreetmap.org/copyright" rel="noreferrer">© OpenStreetMap</a></div>}
    {current?.state === 'ready' && (current.matches.length > 0 ? <ul aria-label={l.matches}>{current.matches.map(({ label, point }, i) =>
      <li key={i}><button type="button" className="route-map-button" onClick={() => select(point)}>{label}</button></li>)}</ul>
      : <p role="status">{l.noResults}</p>)}
    {coordinates && <p role="status">{l.bound}: {coordinates[1].toFixed(5)}, {coordinates[0].toFixed(5)}
      {' '}<button type="button" className="route-map-button" onClick={() => onChoose(null)}>{l.clear}</button></p>}
    <button type="button" className="route-map-button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? l.dismiss : l.pin}</button>
    {open && <>
      <RouteMap all country={country} places={[]} onPicker={select} />
      <div className="place-coordinates">
        <label>{l.latitude}<input value={latitude} inputMode="decimal" onChange={event => setLat(event.target.value)} /></label>
        <label>{l.longitude}<input value={longitude} inputMode="decimal" onChange={event => setLng(event.target.value)} /></label>
      </div>
      <button type="button" className="route-map-button" onClick={() => {
        const point = latitude.trim() && longitude.trim() ? validCoordinates(Number(longitude), Number(latitude)) : null
        if (point) select(point)
        else setInvalid(true)
      }}>{l.bind}</button>
      {invalid && <p role="alert">{l.invalid}</p>}
    </>}
  </div>
}

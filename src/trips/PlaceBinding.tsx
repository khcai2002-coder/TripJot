import { useCallback, useEffect, useRef, useState } from 'react'
import { useT, type Language } from '../i18n/Language'
import { type Coordinates, validCoordinates } from './map4b'

const labels: Record<Language, {
  search: string; recent: string; matches: string; noResults: string; failed: string
  about: string; demo: string; clear: string; bound: string
}> = {
  zh: { search: '搜索地点', recent: '正在搜索…', matches: '匹配地点',
    noResults: '没找到匹配地点。可以保留输入的地名并提交。', failed: '暂时无法搜索。仍可保留地名并提交。',
    about: '搜索由 Photon 提供。选中结果不会改动你输入的地名。',
    demo: '示例只搜索内置的葡萄牙地点。', clear: '更换搜索结果', bound: '已在地图上定位' },
  'zh-TW': { search: '搜尋地點', recent: '正在搜尋…', matches: '符合地點',
    noResults: '找不到符合的地點。可以保留輸入的地名並送出。', failed: '暫時無法搜尋。仍可保留地名並送出。',
    about: '搜尋由 Photon 提供。選取結果不會改動你輸入的地名。',
    demo: '範例僅搜尋內建的葡萄牙地點。', clear: '更換搜尋結果', bound: '已在地圖上定位' },
  en: { search: 'Search places', recent: 'Searching…', matches: 'Matching places',
    noResults: 'No matches. You can still submit the place name you typed.', failed: 'Search is unavailable. You can still submit the place name.',
    about: 'Place search is powered by Photon. Choosing a result does not change what you typed.',
    demo: 'This demo searches a built-in list of places in Portugal.', clear: 'Choose a different match', bound: 'Place located on the map' },
  ja: { search: '場所を検索', recent: '検索中…', matches: '候補の場所',
    noResults: '一致する場所が見つかりません。入力した名前のまま保存できます。', failed: '現在検索できません。入力した名前のまま保存できます。',
    about: '場所検索には Photon を使用しています。候補を選んでも入力した名前は変わりません。',
    demo: 'サンプルでは内蔵のポルトガル各地を検索します。', clear: '別の候補を選ぶ', bound: '地図上に位置を設定しました' },
  ko: { search: '장소 검색', recent: '검색 중…', matches: '일치하는 장소',
    noResults: '일치하는 장소가 없습니다. 입력한 이름 그대로 제출할 수 있습니다.', failed: '검색을 사용할 수 없습니다. 입력한 이름으로 제출할 수 있습니다.',
    about: '장소 검색은 Photon으로 제공됩니다. 결과를 선택해도 입력한 이름은 바뀌지 않습니다.',
    demo: '샘플에서는 내장된 포르투갈 장소 목록을 검색합니다.', clear: '다른 결과 선택', bound: '지도에 위치가 지정되었습니다' },
  ms: { search: 'Cari tempat', recent: 'Sedang mencari…', matches: 'Tempat sepadan',
    noResults: 'Tiada padanan. Anda masih boleh menghantar nama tempat yang ditaip.', failed: 'Carian tidak tersedia. Anda masih boleh menghantar nama tempat itu.',
    about: 'Carian tempat dikuasakan oleh Photon. Memilih hasil tidak mengubah nama yang anda taip.',
    demo: 'Demo ini mencari senarai tempat terbina di Portugal.', clear: 'Pilih padanan lain', bound: 'Lokasi ditetapkan pada peta' },
}

const demoPlaces: { names: Record<Language, string>; local?: string; point: Coordinates }[] = [
  { names: { zh: '里斯本', 'zh-TW': '里斯本', en: 'Lisbon', ja: 'リスボン', ko: '리스본', ms: 'Lisbon' }, local: 'Lisboa', point: [-9.140, 38.722] },
  { names: { zh: '贝伦塔', 'zh-TW': '貝倫塔', en: 'Belém Tower', ja: 'ベレンの塔', ko: '벨렝 탑', ms: 'Menara Belém' }, local: 'Torre de Belém', point: [-9.216, 38.691] },
  { names: { zh: '辛特拉', 'zh-TW': '辛特拉', en: 'Sintra', ja: 'シントラ', ko: '신트라', ms: 'Sintra' }, point: [-9.385, 38.797] },
  { names: { zh: '卡斯凯什', 'zh-TW': '卡斯凱什', en: 'Cascais', ja: 'カスカイス', ko: '카스카이스', ms: 'Cascais' }, point: [-9.422, 38.698] },
  { names: { zh: '罗卡角', 'zh-TW': '羅卡角', en: 'Cabo da Roca', ja: 'ロカ岬', ko: '호카 곶', ms: 'Cabo da Roca' }, point: [-9.500, 38.780] },
  { names: { zh: '奥比杜什', 'zh-TW': '奧比杜什', en: 'Óbidos', ja: 'オビドス', ko: '오비두스', ms: 'Óbidos' }, point: [-9.157, 39.360] },
  { names: { zh: '纳扎雷', 'zh-TW': '納扎雷', en: 'Nazaré', ja: 'ナザレ', ko: '나자레', ms: 'Nazaré' }, point: [-9.070, 39.601] },
  { names: { zh: '科英布拉', 'zh-TW': '科英布拉', en: 'Coimbra', ja: 'コインブラ', ko: '코임브라', ms: 'Coimbra' }, point: [-8.428, 40.205] },
  { names: { zh: '波尔图', 'zh-TW': '波爾圖', en: 'Porto', ja: 'ポルト', ko: '포르투', ms: 'Porto' }, point: [-8.611, 41.150] },
]
const normalize = (text: string) => text.normalize('NFD').replace(/\p{Mark}/gu, '').toLowerCase()
const canSearch = (text: string) => text.length >= 3 || /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]{2}$/u.test(text)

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
      const matches = demoPlaces.filter(place => [...Object.values(place.names), place.local ?? ''].some(name => normalize(name).includes(query)))
        .map(place => ({ label: place.names[language], point: place.point }))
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

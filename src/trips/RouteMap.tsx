import { Component, lazy, Suspense, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { useT } from '../i18n/Language'
import { countryRings, loadShapes, routeBounds, type Coordinates, type CountryShape, type RoutePlace } from './map4b'
import './route-map.css'
import { SketchLandscape } from './SketchLandscape'

const Tiles = lazy(() => import('./MapTiles'))
class TilesFallback extends Component<{ children: ReactNode; fail: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { this.props.fail() }
  render() { return this.state.failed ? null : this.props.children }
}
const text = {
  zh: { all: '全程地图', day: '当天地图', pick: '点击地图标记地点', choose: '点击地图选择坐标，或输入经纬度。',
    fallback: '在线地图暂不可用。你仍可以查看离线路线和地点列表。',
    loading: '地图正在加载。', list: '地点列表', none: '还没有带坐标的已采纳地点。', jump: '查看当天行程',
    close: '关闭地点详情', marker: '地图标记', place: '地点', goMap: '加载地图', detailMap: '查看详细地图', sketchMap: '返回手绘地图', dayBadge: '第{n}天', outline: '国界：Natural Earth' },
  en: { all: 'Trip map', day: 'Day map', pick: 'Drop a pin on the map', choose: 'Tap the map or enter coordinates.',
    fallback: 'Online maps are unavailable. You can still use the offline route and place list.',
    loading: 'Loading map.', list: 'Places', none: 'No adopted places with coordinates yet.', jump: 'View this day',
    close: 'Close place details', marker: 'Map marker', place: 'Place', goMap: 'Load map', detailMap: 'View detailed map', sketchMap: 'Back to illustrated map', dayBadge: 'Day {n}', outline: 'Boundaries: Natural Earth' },
}

type Props = { country: string; places: readonly RoutePlace[]; all: boolean; onDay?: (date: string) => void;
  onPicker?: (coordinates: Coordinates) => void; illustrated?: boolean; dayNumber?: number; sample?: boolean }

export function RouteMap({ country, places, all, onDay, onPicker, illustrated = false, dayNumber, sample = false }: Props) {
  const { language } = useT()
  const l = text[language]
  const host = useRef<HTMLElement>(null)
  const [visible, setVisible] = useState(illustrated)
  const [detailed, setDetailed] = useState(false)
  const sketch = illustrated && !detailed
  const portugalStory = sketch && sample && country === 'PT'
  const useStoryPositions = portugalStory && (all || dayNumber === 3)
  const [shape, setShape] = useState<{ country: string; feature: CountryShape | undefined }>()
  const [tileStatus, setTileStatus] = useState<{ key: string; online: boolean }>()
  const [activeId, setActive] = useState('')
  const countryShape = shape?.country === country ? shape?.feature : undefined
  const picked = places.find(place => place.id === activeId)
  const key = JSON.stringify([country, all, language, countryShape?.properties.iso, places])
  const status = tileStatus?.key === key ? tileStatus.online : undefined
  const format = (place: RoutePlace) => language === 'zh'
    ? (all ? '第' + place.number + '天' : l.place + place.number) + ' · ' + place.label
    : (all ? 'Day ' : l.place + ' ') + place.number + ' · ' + place.label
  const heading = onPicker ? l.pick : all ? l.all : l.day

  useEffect(() => {
    if (!host.current || typeof IntersectionObserver !== 'function') return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setVisible(true)
        observer.disconnect()
      }
    }, { rootMargin: '60px' })
    observer.observe(host.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!visible || portugalStory) return
    let done = false
    loadShapes().then(features => {
      if (!done) setShape({ country, feature: features.find(feature => feature.properties.iso === country) })
    }).catch(() => {
      if (!done) setShape({ country, feature: undefined })
    })
    return () => { done = true }
  }, [country, visible, portugalStory])

  const bounds = routeBounds(places, countryShape, all)
  const [west, south, east, north] = bounds
  const project = ([x, y]: Coordinates) => [8 + (x - west) / (east - west) * 84, 8 + (north - y) / (north - south) * 84]
  const storyAnchors: [number, number][] = [[34,87],[45,75],[37,63],[49,51],[42,39],[55,27],[49,16]]
  const viewPoints = places.map(place => portugalStory && all && storyAnchors[place.number-1]
    ? storyAnchors[place.number-1]
    : portugalStory && dayNumber === 3 && places.length === 2
      ? (place.number === 1 ? [34,34] as [number,number] : [46,72] as [number,number])
      : project(place.coordinates) as [number,number])
  const sketchPolygons = portugalStory
    ? [all
        ? '29,18 37,10 49,8 59,12 68,7 76,11 85,14 83,21 74,24 76,31 66,34 70,40 64,45 66,52 76,56 73,62 65,66 62,71 64,77 56,82 58,88 50,93 34,94 25,90 21,91 24,83 27,76 24,69 27,64 31,58 29,52 34,47 31,41 33,35 36,30 32,25'
        : '26,9 73,5 97,15 97,79 81,88 65,96 53,94 56,84 44,78 38,69 40,58 30,53 23,46 29,34 24,29 22,18']
    : countryRings(countryShape).map(ring => ring.map(point => project(point).join(',')).join(' '))
  const badge = (n: number) => l.dayBadge.replace('{n}', String(n))
  function pickFallback(event: MouseEvent<HTMLDivElement>) {
    if (!onPicker) return
    const box = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - box.left) / box.width * 100 - 8) / 84
    const y = ((event.clientY - box.top) / box.height * 100 - 8) / 84
    onPicker([Math.max(-180, Math.min(180, west + x * (east - west))), Math.max(-90, Math.min(90, north - y * (north - south)))])
  }

  return <section ref={host} className={'route-map card' + (illustrated ? ' route-map-story' : '')} aria-label={heading}>
    <div className="route-map-heading"><h2>{sketch && dayNumber ? <><span>{badge(dayNumber)}</span> {heading}</> : heading}</h2>
      {illustrated && <button type="button" className="route-map-button sketch-map-toggle" aria-pressed={detailed}
        onClick={() => { setDetailed(v => !v); setActive('') }}>{detailed ? l.sketchMap : l.detailMap}</button>}
    </div>
    {!visible && <button type="button" className="route-map-button" onClick={() => setVisible(true)}>{l.goMap}</button>}
    {visible && <div className="route-map-visual" data-state={sketch ? 'illustrated' : status === true ? 'online' : status === false ? 'offline' : 'loading'}>
      <div className="route-map-outline" hidden={!sketch && status === true} onClick={pickFallback}>
        <>{sketch ? <SketchLandscape polygons={sketchPolygons} points={viewPoints} all={all} portuguese={useStoryPositions} /> : <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {countryRings(countryShape).map((ring, index) =>
            <polygon key={index} className="route-country-shape" points={ring.map(point => project(point).join(',')).join(' ')} />)}
          {places.length > 1 && <polyline className="route-map-dashed" points={places.map(place => project(place.coordinates).join(',')).join(' ')} />}
        </svg>}</>
        {places.map((place, index) => {
          const [left, top] = sketch ? viewPoints[index] : project(place.coordinates)
          return <button type="button" key={place.id} className={sketch ? 'route-map-marker sketch-map-marker' : 'route-map-marker'}
            data-side={left > 70 ? 'left' : 'right'} data-color={index % 7}
            aria-label={l.marker + ' · ' + format(place)}
            style={{ left: 'clamp(22px, ' + left + '%, calc(100% - 22px))', top: 'clamp(22px, ' + top + '%, calc(100% - 22px))' }}
            onClick={event => { event.stopPropagation(); setActive(place.id) }}>
            {sketch ? <><span className="sketch-map-dot" /><span className="sketch-place-label"><span>{all ? badge(place.number) : place.number}</span><strong>{place.label}</strong></span></> : place.number}
          </button>
        })}
      </div>
      {!sketch && shape?.country === country && status !== false && <div className="route-map-tile-wrap" style={{ visibility: status === true ? 'visible' : 'hidden' }}>
        <TilesFallback key={key} fail={() => setTileStatus({ key, online: false })}><Suspense fallback={null}>
          <Tiles key={key} places={places} labels={places.map(place => l.marker + ' · ' + format(place))} bounds={bounds}
            language={language} onMarker={place => setActive(place.id)} onPicker={onPicker}
            onStatus={online => setTileStatus({ key, online })} />
        </Suspense></TilesFallback>
      </div>}
    </div>}
    {visible && !sketch && status !== true && <p role="status">{status === false ? l.fallback : l.loading}</p>}
    {onPicker && <p>{l.choose}</p>}
    {picked && <div className="route-map-detail" role="region" aria-label={format(picked)}>
      <strong>{format(picked)}</strong>
      {all && onDay && <button type="button" className="route-map-button" onClick={() => {
        setActive('')
        onDay(picked.date)
      }}>{l.jump}</button>}
      <button type="button" className="route-map-button" onClick={() => setActive('')}>{l.close}</button>
    </div>}
    {places.length > 0 ? <details className="route-map-places" open={sketch ? undefined : true}>
      <summary>{l.list}</summary>
      <ol className="route-map-list" aria-label={l.list}>{places.map(place =>
        <li key={place.id}><button type="button" className="route-map-button" onClick={() => setActive(place.id)}>{format(place)}</button></li>)}</ol>
    </details> : !onPicker && <p>{l.none}</p>}
    {!sketch && status === true && <div className="route-map-attribution" aria-label="Map attribution">
      <a href="https://openfreemap.org/" rel="noreferrer">OpenFreeMap</a>
      <a href="https://www.openmaptiles.org/" rel="noreferrer">© OpenMapTiles</a>
      <a href="https://www.openstreetmap.org/copyright" rel="noreferrer">© OpenStreetMap</a>
    </div>}
    {visible && <small className="sketch-map-credit">{sketch && portugalStory
      ? (language === 'zh' ? '手绘示意 · 非导航' : 'Illustrated overview · Not for navigation') : l.outline}</small>}
  </section>
}

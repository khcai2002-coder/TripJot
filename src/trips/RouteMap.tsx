import { Component, lazy, Suspense, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { useT, type Language } from '../i18n/Language'
import { formatDayLabel, getLanguageMeta } from '../i18n/locale'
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
const text: Record<Language, {
  all: string; day: string; pick: string; choose: string; fallback: string; loading: string
  list: string; none: string; jump: string; close: string; marker: string; place: string
  goMap: string; detailMap: string; sketchMap: string; dayBadge: string; outline: string; sketchCredit: string
}> = {
  zh: { all: '全程地图', day: '当天地图', pick: '点击地图标记地点', choose: '点击地图选择坐标，或输入经纬度。',
    fallback: '在线地图暂不可用。你仍可以查看离线路线和地点列表。',
    loading: '地图正在加载。', list: '地点列表', none: '还没有带坐标的已采纳地点。', jump: '查看当天行程',
    close: '关闭地点详情', marker: '地图标记', place: '地点', goMap: '加载地图', detailMap: '查看详细地图', sketchMap: '返回手绘地图', dayBadge: '第{n}天', outline: '国界：Natural Earth', sketchCredit: '手绘示意 · 非导航' },
  'zh-TW': { all: '全程地圖', day: '當天地圖', pick: '點擊地圖標記地點', choose: '點擊地圖選擇座標，或輸入經緯度。',
    fallback: '線上地圖暫時無法使用。你仍可以查看離線路線和地點清單。',
    loading: '地圖載入中。', list: '地點清單', none: '還沒有附座標的已採納地點。', jump: '查看當天行程',
    close: '關閉地點詳情', marker: '地圖標記', place: '地點', goMap: '載入地圖', detailMap: '查看詳細地圖', sketchMap: '返回手繪地圖', dayBadge: '第{n}天', outline: '國界：Natural Earth', sketchCredit: '手繪示意 · 非導航' },
  en: { all: 'Trip map', day: 'Day map', pick: 'Drop a pin on the map', choose: 'Tap the map or enter coordinates.',
    fallback: 'Online maps are unavailable. You can still use the offline route and place list.',
    loading: 'Loading map.', list: 'Places', none: 'No adopted places with coordinates yet.', jump: 'View this day',
    close: 'Close place details', marker: 'Map marker', place: 'Place', goMap: 'Load map', detailMap: 'View detailed map', sketchMap: 'Back to illustrated map', dayBadge: 'Day {n}', outline: 'Boundaries: Natural Earth', sketchCredit: 'Illustrated overview · Not for navigation' },
  ja: { all: '旅行全体の地図', day: 'この日の地図', pick: '地図をタップしてピンを置く', choose: '地図をタップするか座標を入力してください。',
    fallback: 'オンライン地図を表示できません。オフラインのルートと場所一覧は利用できます。',
    loading: '地図を読み込み中。', list: '場所一覧', none: '位置情報付きの採用スポットはまだありません。', jump: 'この日の予定を見る',
    close: '場所の詳細を閉じる', marker: '地図マーカー', place: '場所', goMap: '地図を読み込む', detailMap: '詳細地図を見る', sketchMap: 'イラスト地図に戻る', dayBadge: '{n}日目', outline: '国境データ：Natural Earth', sketchCredit: 'イラスト地図 · ナビ用途外' },
  ko: { all: '전체 지도', day: '이날의 지도', pick: '지도를 눌러 위치 표시', choose: '지도를 탭하거나 좌표를 입력하세요.',
    fallback: '온라인 지도를 사용할 수 없습니다. 오프라인 경로와 장소 목록은 계속 볼 수 있습니다.',
    loading: '지도를 불러오는 중.', list: '장소 목록', none: '좌표가 등록된 채택 장소가 아직 없습니다.', jump: '이날 일정 보기',
    close: '장소 상세 닫기', marker: '지도 마커', place: '장소', goMap: '지도 불러오기', detailMap: '상세 지도 보기', sketchMap: '일러스트 지도로 돌아가기', dayBadge: '{n}일차', outline: '국경: Natural Earth', sketchCredit: '일러스트 안내도 · 내비게이션용 아님' },
  ms: { all: 'Peta perjalanan', day: 'Peta hari ini', pick: 'Letakkan pin pada peta', choose: 'Ketik peta atau masukkan koordinat.',
    fallback: 'Peta dalam talian tidak tersedia. Anda masih boleh melihat laluan dan senarai tempat luar talian.',
    loading: 'Memuatkan peta.', list: 'Senarai tempat', none: 'Belum ada tempat diterima yang mempunyai koordinat.', jump: 'Lihat hari ini',
    close: 'Tutup butiran tempat', marker: 'Penanda peta', place: 'Tempat', goMap: 'Muatkan peta', detailMap: 'Lihat peta terperinci', sketchMap: 'Kembali ke peta ilustrasi', dayBadge: 'Hari {n}', outline: 'Sempadan: Natural Earth', sketchCredit: 'Gambaran ilustrasi · Bukan untuk navigasi' },
}

type Props = { country: string; places: readonly RoutePlace[]; all: boolean; onDay?: (date: string) => void;
  onPicker?: (coordinates: Coordinates) => void; illustrated?: boolean; dayNumber?: number; sample?: boolean }

export function RouteMap({ country, places, all, onDay, onPicker, illustrated = false, dayNumber, sample = false }: Props) {
  const { language } = useT()
  const l = text[language]
  const mapLang = getLanguageMeta(language).mapLang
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
  const key = JSON.stringify([country, all, mapLang, countryShape?.properties.iso, places])
  const status = tileStatus?.key === key ? tileStatus.online : undefined
  const placePrefix = (n: number) => language === 'zh' || language === 'zh-TW' || language === 'ja' ? l.place + n : l.place + ' ' + n
  const format = (place: RoutePlace) => (all ? formatDayLabel(place.number, language) : placePrefix(place.number)) + ' · ' + place.label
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
            language={mapLang} onMarker={place => setActive(place.id)} onPicker={onPicker}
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
    {visible && <small className="sketch-map-credit">{sketch && portugalStory ? l.sketchCredit : l.outline}</small>}
  </section>
}

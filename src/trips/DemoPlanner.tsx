import { useId, useState } from 'react'
import { useT } from '../i18n/Language'
import { dayTabs } from './dates'
import { demoBudget, demoDays, packing, type Coordinate, type DemoDay, type Localized } from './demoPortugal'
import { demoPhotoCredits } from './demoPhotoCredits'
import { mainlandOutline } from './portugalOutline'
import './demo-planner.css'

type Point = readonly [number, number]
const mapWidth = 360
const overallHeight = 410
const dayHeight = 246
const checklistKey = 'tripmate-demo-portugal-checklist-v1'

const photoUrls = import.meta.glob<string>('../assets/demo-portugal/*.webp', {
  eager: true, query: '?url', import: 'default',
})

function project([lon, lat]: Coordinate): Point {
  return [65 + (lon + 9.85) * 61, 29 + (42.25 - lat) * 65]
}

function routePath(a: Point, b: Point) {
  const mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  return `M${a.join(' ')}L${mid.join(' ')}L${b.join(' ')}`
}

function mapCamera(day: DemoDay | undefined) {
  if (!day) return { scale: 1, x: 0, y: 0 }
  const points = day.stops.map(stop => project(stop.coordinates))
  const axis = (index: 0 | 1) => {
    const values = points.map(point => point[index])
    const min = Math.min(...values)
    const max = Math.max(...values)
    return { range: max - min, center: (min + max) / 2 }
  }
  const x = axis(0)
  const y = axis(1)
  const scale = Math.min(280 / Math.max(x.range, 1), 144 / Math.max(y.range, 1), 175)
  return { scale, x: mapWidth / 2 - x.center * scale, y: dayHeight / 2 - y.center * scale }
}

function RouteMap({ day, dates, onSelect }: {
  day: DemoDay | undefined
  dates: readonly string[]
  onSelect: (date: string) => void
}) {
  const { language } = useT()
  const id = useId()
  const activeDays = day ? [day] : demoDays
  const camera = mapCamera(day)
  const position = (coord: Coordinate): Point => {
    const [x, y] = project(coord)
    return [x * camera.scale + camera.x, y * camera.scale + camera.y]
  }
  const path = activeDays.flatMap(entry => entry.stops.map(stop => position(stop.coordinates)))
  const height = day ? dayHeight : overallHeight
  const label = day ? (language === 'zh' ? '当天路线地图' : 'Day route map')
    : (language === 'zh' ? '全程路线地图' : 'Full trip map')
  return <section className="demo-route-card" aria-label={label}>
    <header className="demo-plan-heading">
      <h2>{label}</h2><span>{day ? `${day.region[language]} · ` : ''}
        {language === 'zh' ? '路线示意 · 非导航' : 'Route diagram · not navigation'}</span>
    </header>
    <div className="demo-route-stage" style={{ aspectRatio: `${mapWidth} / ${height}` }}>
      <svg viewBox={`0 0 ${mapWidth} ${height}`} className="demo-route-art" aria-hidden="true">
        <defs>
          <pattern id={id + '-paper'} width="17" height="17" patternUnits="userSpaceOnUse">
            <path d="M0 17V0H17" fill="none" stroke="#a7c3bc" strokeOpacity=".45" />
          </pattern>
          <marker id={id + '-arrow'} viewBox="0 0 10 10" refX="8" refY="5"
            markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="m1 1 7 4-7 4" fill="none" stroke="#7d4628" strokeWidth="1.7" strokeLinecap="round" />
          </marker>
          <clipPath id={id + '-land'}>
            <path d={mainlandOutline} transform={`translate(${camera.x} ${camera.y}) scale(${camera.scale})`} />
          </clipPath>
        </defs>
        <rect width={mapWidth} height={height} fill="#e8f5f5" />
        <rect width={mapWidth} height={height} fill={`url(#${id}-paper)`} />
        <path d={mainlandOutline} transform={`translate(${camera.x} ${camera.y}) scale(${camera.scale})`}
          fill="#d5e9bc" stroke="#48634b" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
        <g clipPath={`url(#${id}-land)`} fill="none" stroke="#91ad71" strokeOpacity=".58">
          {Array.from({ length: 7 }, (_, i) => <path key={i}
            d={`M-20 ${30 + i * 52}q81 -49 153 5t126 -2t133 1`} />)}
        </g>
        {!day && demoDays.map(entry => <path key={entry.id}
          d={`M${entry.pin.join(' ')}L${position(entry.stops[0].coordinates).join(' ')}`}
          fill="none" stroke="#697b59" strokeWidth="1.1" />)}
        {path.slice(1).map((end, index) => <path key={index} data-route-leg=""
          d={routePath(path[index], end)} fill="none" stroke="#7d4628" strokeWidth="2.2"
          strokeLinecap="round" strokeDasharray="4 4" markerMid={`url(#${id}-arrow)`} />)}
        {path.map(([x, y], index) => <g key={index} transform={`translate(${x} ${y})`}>
          <circle r={day ? 11 : 2.8} fill="#fff7e8" stroke="#7d4628" strokeWidth="1.6" />
          {day && <text textAnchor="middle" dominantBaseline="central" fill="#432a1c" fontSize="12">{index + 1}</text>}
        </g>)}
      </svg>
      {!day && demoDays.map((entry, index) => <button key={entry.id} type="button" className="demo-map-pin"
        style={{ left: `${entry.pin[0] / mapWidth * 100}%`, top: `${entry.pin[1] / height * 100}%` }}
        aria-label={language === 'zh' ? `查看第${index + 1}天：${entry.region.zh}` : `Open day ${index + 1}: ${entry.region.en}`}
        onClick={() => onSelect(dates[index])}><span>{index + 1}</span></button>)}
    </div>
  </section>
}

function readChecklist() {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(checklistKey) ?? '[]')
    return Array.isArray(data) ? packing.map(item => item.id).filter(id => data.includes(id)) : []
  } catch {
    return []
  }
}

export function DemoPlanner({ start, end, selected, onSelect }: {
  start: string
  end: string
  selected: string
  onSelect: (date: string) => void
}) {
  const { language } = useT()
  const dates = dayTabs(start, end).map(day => day.date)
  const number = dates.indexOf(selected)
  const day = demoDays[number]
  const [checked, setChecked] = useState(readChecklist)
  const text = (entry: Localized) => entry[language]
  const timetable = language === 'zh' ? '当天时间表' : 'Daily timetable'
  const money = new Intl.NumberFormat(language, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
  const total = demoBudget.reduce((sum, line) => sum + line.amount, 0)
  const credit = day && demoPhotoCredits[day.id]
  const photo = day && photoUrls[`../assets/demo-portugal/${day.id}.webp`]

  return <div className="demo-planner">
    <RouteMap day={day} dates={dates} onSelect={onSelect} />
    {day ? <div className="demo-plan-details">
      {photo && credit && <figure key={day.id} className="demo-plan-photo">
        <img src={photo} alt={text(day.photoTitle)} loading="lazy" decoding="async" />
        <figcaption>{text(day.photoTitle)}
          <div className="demo-photo-credit">{language === 'zh' ? '摄影：' : 'Photo: '}
            <a href={credit.source}>{credit.author}</a> · <a href={credit.licenseUrl}>{credit.license}</a>
            {' · '}{language === 'zh' ? '已缩放，画面可能裁切' : 'Resized; display crop'}
          </div>
        </figcaption>
      </figure>}
      <section className="demo-plan-paper">
        <header className="demo-plan-heading"><h2>{timetable}</h2><span>{text(day.region)}</span></header>
        <ol className="demo-plan-schedule" aria-label={timetable}>
          {day.stops.map((stop, index) => <li key={stop.time}>
            <span aria-hidden="true">{index + 1}</span><time dateTime={stop.time}>{stop.time}</time>
            <strong>{text(stop.name)}</strong>
          </li>)}
        </ol>
      </section>
    </div> : <div className="demo-plan-details">
      <section className="demo-plan-paper">
        <header className="demo-plan-heading">
          <h2>{language === 'zh' ? '旅行待办' : 'Trip checklist'}</h2>
          <span>{checked.length}/{packing.length}</span>
        </header>
        <ul className="demo-plan-checklist">{packing.map(item => <li key={item.id}>
          <label><input type="checkbox" checked={checked.includes(item.id)} onChange={event => {
            const next = checked.filter(id => id !== item.id)
            if (event.currentTarget.checked) next.push(item.id)
            setChecked(next)
            try { localStorage.setItem(checklistKey, JSON.stringify(next)) } catch { /* Keep session state. */ }
          }} />{text(item.name)}</label>
        </li>)}</ul>
      </section>
      <section className="demo-plan-paper">
        <header className="demo-plan-heading">
          <h2>{language === 'zh' ? '预算清单' : 'Budget overview'}</h2>
          <span>{language === 'zh' ? '示例估算' : 'Sample estimate'}</span>
        </header>
        <dl className="demo-plan-budget">
          {demoBudget.map(line => <div key={line.name.en}><dt>{text(line.name)}</dt><dd>{money.format(line.amount)}</dd></div>)}
          <div className="demo-plan-total"><dt>{language === 'zh' ? '合计' : 'Total'}</dt><dd>{money.format(total)}</dd></div>
        </dl>
      </section>
    </div>}
  </div>
}

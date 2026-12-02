import { useEffect, useState, type ReactNode } from 'react'
import { Icon } from '../components/Icon'
import { PageTitle } from '../components/Shell'
import { useT } from '../i18n/Language'
import { itemTypes, type Item } from './api'
import { countdown, dayTabs, inclusiveDays, localDate, shiftDate } from './dates'
import { countryImage } from './countries'
import { Postcard } from './Postcard'
import './itinerary.css'

const sections = [
  { key: 'plan', icon: 'plan' },
  { key: 'notes', icon: 'notes' },
  { key: 'timeline', icon: 'timeline' },
] as const

const photos = ['dreamPhoto', 'stayPhoto', 'viewPhoto'] as const
const ticketFields = ['flight', 'seat', 'gate'] as const
const budgetRows = ['flights', 'stayCost', 'food', 'fun', 'total'] as const
const icons = { stay: 'stay', transport: 'plane', budget: 'budget', see: 'pin', eat: 'eat', book: 'book' } as const
const budgetCategories: Record<string, typeof budgetRows[number]> = {
  stay: 'stayCost', transport: 'flights', eat: 'food', see: 'fun', book: 'fun',
  flights: 'flights', food: 'food', fun: 'fun',
}
type TripDates = { start: string; end: string }
type Ticket = TripDates & { country: string; items: readonly Item[] }

function useDateLabels(includeYear = false) {
  const { language } = useT()
  const date = new Intl.DateTimeFormat(language, { year: includeYear ? 'numeric' : undefined, month: 'short', day: 'numeric', timeZone: 'UTC' })
  const weekday = new Intl.DateTimeFormat(language, { weekday: 'short', timeZone: 'UTC' })
  return (iso: string) => {
    const value = new Date(iso)
    return { date: date.format(value), weekday: weekday.format(value) }
  }
}

function Calendar() {
  return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 5h14v12H3zm0 4h14M7 3v4m6-4v4m-6 6h2" />
  </svg>
}

function Airplane() {
  return <svg className="airplane" viewBox="0 0 38 25" aria-hidden="true">
    <path d="m15 11-4-7 4-1 9 8m-13 1L7 6 3 5l2 9" />
    <path d="M3 13q11-1 25-3c4 0 7 2 8 4-2 3-8 4-15 4H8q-4 0-5-5z" />
    <path d="m24 15-9 8-5-1 5-6" />
    <path className="airplane-windows" d="M23 13.8h1m2.5-.4h1m2.5-.3h1" />
  </svg>
}

function FlightPath() {
  return <div className="flight-path" aria-hidden="true">
    <svg className="flight-trail" viewBox="0 0 60 25" preserveAspectRatio="none" aria-hidden="true">
      <path d="M2 18c10 7 20 5 24-1 4-7-5-11-8-5-5 10 18 14 40-6" />
    </svg>
    <Airplane />
  </div>
}

export function BoardingPass({ country, start, end, items }: Ticket) {
  const { t } = useT()
  const labels = useDateLabels(true)
  const transport = items.filter(item => item.type === 'transport')
  const fields = ticketFields.map(key => {
    const value = transport.find(item => item.meta[key]?.trim())?.meta[key]?.trim()
    return { key, value }
  })

  return <article className="boarding-pass" aria-label={t('boardingPass')}>
    <div className="ticket-main">
      <h2><Icon name="plane" />{t('boardingPass')}</h2>
      <div className="ticket-dates">
        {([['from', start], ['to', end]] as const).map(([key, iso], index) => {
          const label = labels(iso)
          return <div key={key} className={index ? 'ticket-end' : 'ticket-start'}>
            <span>{t(key)}</span>
            <time dateTime={iso}>
              <strong><Calendar /><b>{label.date}</b></strong>
              <small>({label.weekday})</small>
            </time>
          </div>
        })}
        <FlightPath />
      </div>
      <dl className="ticket-fields">
        <div className="ticket-duration"><dt>{t('duration')}</dt>
          <dd><strong><Calendar />{t('days').replace('{n}', String(inclusiveDays(start, end)))}</strong></dd>
        </div>
        {fields.map(({ key, value }) => <div key={key}><dt>{t(key)}</dt><dd>{value}</dd></div>)}
      </dl>
    </div>
    <Postcard code={country} />
  </article>
}

function Countdown({ start, end, confirmed }: TripDates & { confirmed: string }) {
  const { t } = useT()
  const [today, setToday] = useState(localDate)
  useEffect(() => {
    const timer = window.setInterval(() => setToday(localDate()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  const { days, percent, phase } = countdown(start, end, localDate(new Date(confirmed)), today)
  return <section className="countdown" aria-label={t('countdown')}>
    <svg className="countdown-sparks" viewBox="0 0 20 20" aria-hidden="true"><path d="M2 9l5 2M8 2l3 5m5-3-1 5" /></svg>
    <div className="countdown-label">
      {phase === 'before' ? <><strong>{days}</strong><span>{t('daysToGo')}</span></> :
        phase === 'during' ? t('tripDay').replace('{n}', String(days)).replace('{total}', String(inclusiveDays(start, end))) : t('ended')}
    </div>
    <div className="progress-row">
      <div className="countdown-track" role="progressbar" aria-label={t('countdown')}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <span className="countdown-fill" style={{ width: percent + '%' }} />
        <span className="countdown-marker" style={{ left: percent + '%' }}>
          <span className="percent">{percent}%</span>
          <svg className="hiker" viewBox="0 0 32 34" aria-hidden="true">
            <path d="M11 12q-7-1-7 8l6 2 4-9z" fill="#E7AE81" />
            <path d="m17 20-3 7-7 5m10-12 4 7 5 4m-3-12 3 2-2 12" fill="none" />
            <path d="m12 12 7 1 1 10-10-1z" fill="#A0C496" />
            <path d="m16 15 3 5 6-2" fill="none" />
            <circle cx="17" cy="8" r="4" fill="#F5CCA8" />
            <path d="m11 7 12 1m-10-1 1-4 6 1 1 4" fill="#FDE068" />
          </svg>
        </span>
      </div>
      <div className="countdown-flight" aria-hidden="true">
        <svg className="airplane-motion" viewBox="0 0 14 16" aria-hidden="true">
          <path d="M3 5h7M1 9h7m-3 4h5" />
        </svg>
        <Airplane />
      </div>
    </div>
  </section>
}

function DayPicker({ start, end, selected, onSelect }: TripDates & {
  selected: string; onSelect: (date: string) => void
}) {
  const { t } = useT()
  const labels = useDateLabels()
  return <div className="day-picker" role="group" aria-label={t('tripDays')}>
    <button type="button" aria-pressed={selected === ''} onClick={() => onSelect('')}>{t('all')}</button>
    {dayTabs(start, end).map(({ date, day }) => {
      const label = labels(date)
      return <button type="button" key={date} aria-pressed={selected === date} onClick={() => onSelect(date)}>
        {t('day').replace('{n}', String(day))}
        <time dateTime={date}>{label.date}<span>{label.weekday}</span></time>
      </button>
    })}
  </div>
}

function Budget({ items }: { items: readonly Item[] }) {
  const { language, t } = useT()
  const totals = new Map<string, Map<string, number>>()
  for (const item of items) {
    if (item.cost_estimate === null || !item.currency) continue
    const source = item.type === 'budget' ? item.meta.category ?? '' : item.type
    const category = Object.hasOwn(budgetCategories, source) ? budgetCategories[source] : undefined
    const currency = item.currency
    for (const row of category ? [category, 'total'] : ['total']) {
      const amounts = totals.get(row) ?? new Map()
      amounts.set(currency, (amounts.get(currency) ?? 0) + item.cost_estimate)
      totals.set(row, amounts)
    }
  }
  return <>
    <p className="budget-estimate">{t('estimate')}</p>
    <dl className="budget-rows">{budgetRows.map(row => <div key={row}>
      <dt>{t(row)}</dt>
      <dd>{Array.from(totals.get(row) ?? [], ([currency, value]) =>
        new Intl.NumberFormat(language, { style: 'currency', currency }).format(value)).join(' · ') || t('emptyAmount')}</dd>
    </div>)}</dl>
  </>
}

function ItemCards({ items }: { items: readonly Item[] }) {
  const { t } = useT()
  return <div className="item-cards">{itemTypes.map(type => {
    const entries = items.filter(item => item.type === type)
    return <article className={`item-card item-${type}`} key={type}>
      <h2><Icon name={icons[type]} /> {t(type)}</h2>
      {type === 'budget' && <Budget items={items} />}
      {entries.length ? <ul>{entries.map(item => <li key={item.id}>
        <strong>{item.title}</strong>{item.body && <p className="trip-note">{item.body}</p>}
      </li>)}</ul> : <div className="ruled"><p>{t('itemHint')}</p></div>}
    </article>
  })}</div>
}

export function Itinerary({ title, start, end, country, confirmed, items, sample = false, actions }: Ticket & {
  title: string; confirmed: string; sample?: boolean; actions?: ReactNode
}) {
  const { t } = useT()
  const [section, setSection] = useState<typeof sections[number]['key']>('plan')
  const [selected, setSelected] = useState('')
  const image = countryImage(country)
  return <div className="itinerary">
    <header className="itinerary-heading">
      <div className="itinerary-title-row">
        <svg className="title-rays" viewBox="0 0 24 32" aria-hidden="true"><path d="m20 10-8-7m5 14L3 14m14 10L6 29" /></svg>
        <PageTitle>{title}</PageTitle>
        <div className="heading-flight" aria-hidden="true">
          <svg className="heading-clover" viewBox="0 0 26 27" aria-hidden="true">
            <path d="M12 16C1 17 2 7 9 10 5 1 16 1 15 9c7-7 14 3 5 6 7 6-2 12-7 4-1 3-3 5-6 6z" />
          </svg>
          <FlightPath />
        </div>
      </div>
      {sample && <span className="sample-label">{t('sampleLabel')}</span>}
      <svg className="heading-cloud" viewBox="0 0 72 33" aria-hidden="true">
        <path d="M13 29C0 30 1 15 13 15c0-9 13-13 19-5 7-14 24-9 26 3 15-1 16 15 4 16z" />
      </svg>
    </header>
    {actions}
    {section === 'plan' ? <>
      <BoardingPass country={country} start={start} end={end} items={items} />
      <div className="itinerary-controls">
        <Countdown start={start} end={end} confirmed={confirmed} />
        <DayPicker start={start} end={end} selected={selected} onSelect={setSelected} />
      </div>
      <section className="photo-slots" aria-label={t('photos')}>{photos.map(photo => <figure key={photo}>
        <Icon name="scraps" /><figcaption>{t(photo)}</figcaption>
      </figure>)}</section>
      <ItemCards items={selected ? items.filter(item => item.day_date === selected) : items} />
    </> : <section className="card itinerary-placeholder">
      <h2>{t(section)}</h2><p>{t(section === 'notes' ? 'notesEmpty' : 'timelineEmpty')}</p>
    </section>}
    <footer className="trip-footer" aria-hidden="true">{image && <img src={image} alt="" />}</footer>
    <nav className="finished-nav" aria-label={t('navigation')}>
      {sections.map(({ key, icon }) => <button type="button" key={key} aria-current={section === key ? 'page' : undefined}
        onClick={() => { setSection(key); window.scrollTo(0, 0) }}><Icon name={icon} />{t(key)}</button>)}
    </nav>
  </div>
}

export function DemoPage() {
  const { t } = useT()
  const [today] = useState(localDate)
  const start = shiftDate(today, 12)
  const items: Item[] = [
    { id: 'stay', type: 'stay', title: t('demoStay'), day_date: start, cost_estimate: 270, currency: 'EUR', body: null, meta: {} },
    { id: 'see', type: 'see', title: t('demoSee'), day_date: shiftDate(start, 1), cost_estimate: 15, currency: 'EUR', body: null, meta: {} },
    { id: 'eat', type: 'eat', title: t('demoEat'), day_date: start, cost_estimate: 5, currency: 'EUR', body: null, meta: {} },
    { id: 'book', type: 'book', title: t('demoBook'), day_date: shiftDate(start, 3), cost_estimate: null, currency: null, body: null, meta: {} },
    { id: 'transport', type: 'transport', title: t('demoTransport'), day_date: shiftDate(start, 1), cost_estimate: null, currency: null, body: null, meta: {} },
    { id: 'food', type: 'budget', title: t('demoFood'), day_date: shiftDate(start, 2), cost_estimate: 20, currency: 'EUR', body: null, meta: { category: 'food' } },
  ]
  return <Itinerary title={t('demoTitle')} country="PT" start={start} end={shiftDate(start, 6)}
    confirmed={shiftDate(today, -12) + 'T12:00:00'} items={items} sample />
}

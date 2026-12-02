import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Icon } from '../components/Icon'
import { PageTitle } from '../components/Shell'
import { useT } from '../i18n/Language'
import { itemTypes, type Item } from './api'
import { countdown, dayTabs, inclusiveDays, localDate, shiftDate, visibleDayLimit } from './dates'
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

function useDateLabels() {
  const { language } = useT()
  const date = new Intl.DateTimeFormat(language, { month: 'short', day: 'numeric', timeZone: 'UTC' })
  const weekday = new Intl.DateTimeFormat(language, { weekday: 'short', timeZone: 'UTC' })
  return (iso: string) => {
    const value = new Date(iso)
    return { date: date.format(value), weekday: weekday.format(value) }
  }
}

export function BoardingPass({ country, start, end, items }: Ticket) {
  const { t } = useT()
  const labels = useDateLabels()
  const transport = items.filter(item => item.type === 'transport')
  const fields = ticketFields.flatMap(key => {
    const value = transport.find(item => item.meta[key]?.trim())?.meta[key]?.trim()
    return value ? [{ key, value }] : []
  })

  return <article className="boarding-pass" aria-label={t('boardingPass')}>
    <div className="ticket-main">
      <h2>{t('boardingPass')}</h2>
      <div className="ticket-dates">
        {([['from', start], ['to', end]] as const).map(([key, iso], index) => {
          const label = labels(iso)
          return <div key={key} className={index ? 'ticket-end' : 'ticket-start'}>
            <span>{t(key)}</span>
            <time dateTime={iso}>{label.date}<small>{label.weekday} · {iso.slice(0, 4)}</small></time>
          </div>
        })}
        <Icon name="plane" />
      </div>
      <div className="ticket-duration">
        <span>{t('duration')}</span>
        <strong>{t('days').replace('{n}', String(inclusiveDays(start, end)))}</strong>
      </div>
      {fields.length > 0 && <dl className="ticket-fields">{fields.map(({ key, value }) =>
        <div key={key}><dt>{t(key)}</dt><dd>{value}</dd></div>)}</dl>}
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
    <div className="countdown-label">
      {phase === 'before' ? <><strong>{days}</strong> {t('daysToGo')}</> :
        phase === 'during' ? t('tripDay').replace('{n}', String(days)).replace('{total}', String(inclusiveDays(start, end))) : t('ended')}
      <span className="percent">{percent}%</span>
    </div>
    <div className="progress-row">
      <div className="countdown-track" role="progressbar" aria-label={t('countdown')}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <span style={{ width: percent + '%' }} /><i style={{ left: percent + '%' }}><Icon name="walk" /></i>
      </div>
      <Icon name="plane" />
    </div>
  </section>
}

function DayPicker({ start, end, selected, onSelect }: TripDates & {
  selected: string; onSelect: (date: string) => void
}) {
  const { t } = useT()
  const labels = useDateLabels()
  return <div className="day-picker" role="group" aria-label={t('tripDays')}
    style={{ '--visible-days': visibleDayLimit } as CSSProperties}>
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
  return <div className="itinerary">
    <header className="itinerary-heading">
      <div><Icon name="people" />{sample && <span className="sample-label">{t('sampleLabel')}</span>}</div>
      <PageTitle>{title}</PageTitle>
      <div className="plane-line" aria-hidden="true"><Icon name="plane" /></div>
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
    </> : <section className="item-card itinerary-placeholder">
      <h2>{t(section)}</h2><p>{t(section === 'notes' ? 'notesEmpty' : 'timelineEmpty')}</p>
    </section>}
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

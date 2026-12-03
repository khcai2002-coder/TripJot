import { RouteMap } from './RouteMap'
import { mapPlaces } from './map4b'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../components/Icon'
import { PageTitle } from '../components/Shell'
import { useT } from '../i18n/Language'
import { itemTypes, type Item } from './api'
import { countdown, dayTabs, inclusiveDays, isIsoDate, localDate, shiftDate } from './dates'
import { countryImage } from './countries'
import { Postcard } from './Postcard'
import { DiscussionPanel } from './DiscussionPanel'
import { DirectTripLists } from './DirectTripLists'
import { PhotoSection } from './photos/PhotoSection'
import type { PhotoGroup } from './photos/photoTypes'
import type { DiscussionAction, DiscussionController, Phase4Item } from './phase4'
import { applyDemoDiscussion, evaluateDemoDiscussion, makeDemoDiscussion } from './phase4Demo'
import './itinerary.css'

const sections = [
  { key: 'plan', icon: 'plan' },
  { key: 'notes', icon: 'notes' },
  { key: 'timeline', icon: 'timeline' },
] as const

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

function TicketDirection() {
  return <span className="ticket-direction" aria-hidden="true">
    <span className="ticket-direction-tail" />
    <svg viewBox="0 0 12 12" aria-hidden="true" focusable="false">
      <path d="M1 6h9m-4-4 4 4-4 4" />
    </svg>
  </span>
}

export function BoardingPass({ country, start, end, items }: Ticket) {
  const { t } = useT()
  const labels = useDateLabels(true)
  const ticketMain = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const main = ticketMain.current
    const ticket = main?.parentElement
    if (!main || !ticket || typeof ResizeObserver === 'undefined') return

    // Size the image track from the content so wrapping text cannot make grid
    // resolve the image width and row height against different measurements.
    const updateStubWidth = () => {
      const width = `${main.getBoundingClientRect().height * 3 / 4}px`
      if (ticket.style.getPropertyValue('--stub-width') !== width) {
        ticket.style.setProperty('--stub-width', width)
      }
    }
    updateStubWidth()
    let frame = 0
    const observer = new ResizeObserver(() => {
      window.cancelAnimationFrame(frame)
      frame = window.requestAnimationFrame(updateStubWidth)
    })
    observer.observe(main)
    return () => {
      observer.disconnect()
      window.cancelAnimationFrame(frame)
    }
  }, [])
  const transport = items.filter(item => item.type === 'transport')
  const fields = ticketFields.map(key => {
    const value = transport.find(item => item.meta[key]?.trim())?.meta[key]?.trim()
    return { key, value }
  })

  return <article className="boarding-pass" aria-label={t('boardingPass')}>
    <div className="ticket-main" ref={ticketMain}>
      <h2><Airplane />{t('boardingPass')}</h2>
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
        <TicketDirection />
      </div>
      <dl className={fields.some(({ value }) => (value?.length ?? 0) > 12) ? 'ticket-fields ticket-fields-long' : 'ticket-fields'}>
        <div className="ticket-duration"><dt>{t('duration')}</dt>
          <dd><strong><Calendar />{t('days').replace('{n}', String(inclusiveDays(start, end)))}</strong></dd>
        </div>
        {fields.map(({ key, value }) => <div key={key}><dt>{t(key)}</dt><dd>{value}</dd></div>)}
      </dl>
    </div>
    <Postcard code={country} />
  </article>
}

function Countdown({ start, end, confirmed, demoToday }: TripDates & { confirmed: string; demoToday?: string }) {
  const { t } = useT()
  const [today, setToday] = useState(localDate)
  useEffect(() => {
    if (demoToday) return
    const timer = window.setInterval(() => setToday(localDate()), 30_000)
    return () => window.clearInterval(timer)
  }, [demoToday])
  const { days, percent, phase } = countdown(start, end, localDate(new Date(confirmed)), demoToday ?? today)
  const countdownLabel = t(phase === 'before' ? 'countdown' : 'returnCountdown')
  const [daysLeftPrefix, daysLeftSuffix] = t(days === 1 ? 'oneDayLeft' : 'daysLeft').split('{n}')
  return <section className="countdown" aria-label={countdownLabel}>
    <svg className="countdown-sparks" viewBox="0 0 20 20" aria-hidden="true"><path d="M2 9l5 2M8 2l3 5m5-3-1 5" /></svg>
    <div className={phase === 'during' ? 'countdown-label countdown-days-left' : 'countdown-label'}>
      {phase === 'before' ? <><strong>{days}</strong><span>{t('daysToGo')}</span></> :
        phase === 'during' ? <>{daysLeftPrefix}<strong>{days}</strong>{daysLeftSuffix}</> :
        t(phase === 'return-today' ? 'returnToday' : 'ended')}
    </div>
    <div className="progress-row">
      <div className="countdown-track" role="progressbar" aria-label={countdownLabel}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <span className="countdown-fill" style={{ width: percent + '%' }} />
        <span className="countdown-marker" style={{ left: percent + '%' }}>
          <span className="percent">{percent}%</span>
          <svg className="suitcase" viewBox="0 0 28 25" aria-hidden="true">
            <path d="M10 7V4q0-2 2-2h4q2 0 2 2v3" fill="none" />
            <path d="M6 7h16q3 0 3 3v9q0 3-3 3H6q-3 0-3-3v-9q0-3 3-3z" fill="#e7b38f" />
            <path d="M9 8v13M19 8v13M7 22v1m14-1v1m-7-10 2 2-2 2-2-2z" fill="none" />
          </svg>
        </span>
      </div>
      <div className="countdown-flight" aria-hidden="true">
        {phase === 'before' ? <>
          <svg className="airplane-motion" viewBox="0 0 14 16" aria-hidden="true">
            <path d="M3 5h7M1 9h7m-3 4h5" />
          </svg>
          <Airplane />
        </> : <svg className="home" viewBox="0 0 38 25" aria-hidden="true">
          <path d="M9 11v11h20V11M5 13l14-10 14 10M24 6V3h4v6" fill="#fffdf7" />
          <path d="M17 22v-7h5v7M12 14h2v3h-2zM25 14h2v3h-2z" fill="#e7b38f" />
        </svg>}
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

function ItemCards({ items, direct = false }: { items: readonly Item[]; direct?: boolean }) {
  const { t } = useT()
  return <div className="item-cards">{itemTypes.filter(type => !direct || type !== 'budget').map(type => {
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

function noteItems(items: readonly Phase4Item[]): Item[] {
  return items.flatMap(item => {
    if (item.type === 'timeline' || item.type === 'budget_note') return []
    return [{ ...item, type: item.type === 'place' ? 'see' : item.type }]
  })
}

function TimelineEntries({ items, heading }: { items: readonly Phase4Item[]; heading: string }) {
  const { t } = useT()
  const label = useDateLabels(true)
  const timeline = items.filter(item => item.type === 'timeline').sort((a, b) =>
    (a.day_date ?? '9999-12-31').localeCompare(b.day_date ?? '9999-12-31')
    || (a.time ?? '24:00').localeCompare(b.time ?? '24:00'))
  return <section className="card phase4-timeline">
    <h2>{heading}</h2>
    {timeline.length ? <ol aria-label={heading}>{timeline.map(item => <li key={item.id}>
      <p className="phase4-timeline-date">{item.day_date ? <time dateTime={item.day_date}>{label(item.day_date).date}</time>
        : t('phaseAnyDay')}{item.time && <> · <time dateTime={item.time}>{item.time.slice(0, 5)}</time></>}</p>
      <strong>{item.title}</strong>
      {item.body && <p className="trip-note">{item.body}</p>}
    </li>)}</ol> : <p>{t('timelineEmpty')}</p>}
  </section>
}

export function Itinerary({ title, start, end, country, confirmed, items, sample = false, actions, demoToday, discussion, photoGroup }: Ticket & {
  title: string; confirmed: string; sample?: boolean; actions?: ReactNode; demoToday?: string; discussion?: DiscussionController; photoGroup?: PhotoGroup
}) {
  const { t } = useT()
  const [section, setSection] = useState<typeof sections[number]['key']>('plan')
  const [selected, setSelected] = useState('')
  const [photoVisit] = useState(() => Math.random().toString(36).slice(2))
  const image = countryImage(country)
  const displayItems = discussion ? noteItems(discussion.snapshot.items) : items
  const selectedItems = selected ? displayItems.filter(item => item.day_date === selected) : displayItems
  const selectedTimeline = discussion?.snapshot.items.filter(item => item.type === 'timeline' && item.day_date === selected) ?? []
  const places = mapPlaces(discussion?.snapshot.items ?? [], dayTabs(start, end), selected)
  const selectMapDay = (date: string) => {
    setSelected(date)
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.day-picker [aria-pressed=true]')?.focus())
  }
  return <div className="itinerary">
    <header className="itinerary-heading">
      <div className="itinerary-title-row">
        <svg className="title-rays" viewBox="0 0 24 32" aria-hidden="true"><path d="m20 10-8-7m5 14L3 14m14 10L6 29" /></svg>
        <PageTitle>{title}</PageTitle>
        <div className="heading-flight" aria-hidden="true">
          <svg className="heading-clover" viewBox="0 0 26 27" aria-hidden="true">
            <path d="M12 16C1 17 2 7 9 10 5 1 16 1 15 9c7-7 14 3 5 6 7 6-2 12-7 4-1 3-3 5-6 6z" />
          </svg>
          <Airplane />
        </div>
      </div>
      {sample && <span className="sample-label">{t('sampleLabel')}</span>}
      <svg className="heading-cloud" viewBox="0 0 72 33" aria-hidden="true">
        <path d="M13 29C0 30 1 15 13 15c0-9 13-13 19-5 7-14 24-9 26 3 15-1 16 15 4 16z" />
      </svg>
    </header>
    {actions}
    {section === 'plan' ? <>
      <BoardingPass country={country} start={start} end={end} items={displayItems} />
      <div className="itinerary-controls">
        <Countdown start={start} end={end} confirmed={confirmed} demoToday={demoToday} />
        <DayPicker start={start} end={end} selected={selected} onSelect={setSelected} />
      </div>
      <RouteMap key={'map:' + (selected || 'all')} country={country} places={places} all={!selected} onDay={selectMapDay} />
      {selected && <PhotoSection key={'photos:' + selected} dayDate={selected} start={start} end={end} group={photoGroup}
        visitSeed={photoVisit} demo={sample} />}
      {!selected && discussion && <DirectTripLists snapshot={discussion.snapshot} perform={discussion.perform} />}
      {selected && <TimelineEntries items={selectedTimeline} heading={t('phaseTimelineForDay')} />}
      <ItemCards items={selectedItems} direct={!!discussion} />
    </> : section === 'notes' ?
      (discussion ? <DiscussionPanel snapshot={discussion.snapshot} start={start} end={end} perform={discussion.perform} country={country} demo={sample} />
        : <section className="card itinerary-placeholder"><h2>{t('notes')}</h2><p>{t('phaseDiscussionUnavailable')}</p></section>)
      : <TimelineEntries items={discussion?.snapshot.items ?? []} heading={t('timeline')} />}
    <footer className="trip-footer" aria-hidden="true">{image && <img src={image} alt="" />}</footer>
    <nav className="finished-nav" aria-label={t('navigation')}>
      {sections.map(({ key, icon }) => <button type="button" key={key} aria-current={section === key ? 'page' : undefined}
        onClick={() => { setSection(key); window.scrollTo(0, 0) }}><Icon name={icon} />{t(key)}</button>)}
    </nav>
  </div>
}

export function DemoPage() {
  const { t, language } = useT()
  const [started] = useState(Date.now)
  const [now, setNow] = useState(started)
  const [actions, setActions] = useState<{ action: DiscussionAction; at: number }[]>([])
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  async function perform(action: DiscussionAction) {
    const at = Date.now()
    setActions(current => [...current, { action, at }])
    setNow(at)
    return true
  }
  const requestedToday = new URLSearchParams(window.location.search).get('today')
  const demoToday = requestedToday && isIsoDate(requestedToday) ? requestedToday : undefined
  const start = '2026-12-15'
  const items: Item[] = [
    { id: 'stay', type: 'stay', title: t('demoStay'), day_date: start, cost_estimate: 270, currency: 'EUR', body: null, meta: {} },
    { id: 'see', type: 'see', title: t('demoSee'), day_date: shiftDate(start, 1), cost_estimate: 15, currency: 'EUR', body: null, meta: {} },
    { id: 'eat', type: 'eat', title: t('demoEat'), day_date: start, cost_estimate: 5, currency: 'EUR', body: null, meta: {} },
    { id: 'book', type: 'book', title: t('demoBook'), day_date: shiftDate(start, 3), cost_estimate: null, currency: null, body: null, meta: {} },
    { id: 'transport', type: 'transport', title: t('demoTransport'), day_date: shiftDate(start, 1), cost_estimate: null, currency: null, body: null, meta: {} },
    { id: 'food', type: 'budget', title: t('demoFood'), day_date: shiftDate(start, 2), cost_estimate: 20, currency: 'EUR', body: null, meta: { category: 'food' } },
  ]
  const model = actions.reduce((state, record, index) =>
    applyDemoDiscussion(state, record.action, record.at, 'demo-user-entry-' + index),
  makeDemoDiscussion(language, started, start, items))
  const snapshot = evaluateDemoDiscussion(model, now)
  return <Itinerary title={t('demoTitle')} country="PT" start={start} end={shiftDate(start, 6)}
    confirmed="2026-11-21T12:00:00" items={items} sample demoToday={demoToday} discussion={{ snapshot, perform }} />
}

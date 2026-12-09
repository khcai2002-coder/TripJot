import { ArrangementPhotoStack } from './photos/ArrangementPhotoStack'
import type { ArrangementPhoto } from './photos/arrangementPhotos'
import { useArrangementPhotos, type ArrangementPhotoIndex } from './photos/useArrangementPhotos'
import { demoPhotos } from './photos/PhotoGallery'
import { ArrangementNote } from './ArrangementNote'
import { RouteMap } from './RouteMap'
import { Link } from 'react-router'
import { useArchiveBack, useHistoryTab } from './historyNavigation'
import { TripHistoryPanel } from './TripHistoryPanel'
import { demoPastTrip } from './tripHistory'
import { mapPlaces } from './map4b'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ReminderBell, TripMenu } from './TripTools'
import { Icon } from '../components/Icon'
import { Card, PageTitle, PillButton } from '../components/Shell'
import { useT } from '../i18n/Language'
import { formatListJoin, formatShortMonthDay } from '../i18n/locale'
import type { Item } from './api'
import { countdown, dayTabs, inclusiveDays, isIsoDate, localDate, shiftDate } from './dates'
import { countryImage, countryName } from './countries'
import { Postcard } from './Postcard'
import { DiscussionPanel } from './DiscussionPanel'
import { GroupNameEditor } from './GroupNameEditor'
import { DirectTripLists } from './DirectTripLists'
import { PhotoSection } from './photos/PhotoSection'
import { usePreviewPhotoWall, type PreviewPhotoWall } from './photos/usePreviewPhotoWall'
import type { PhotoGroup } from './photos/photoTypes'
import type { DiscussionAction, DiscussionController, Phase4Item } from './phase4'
import { isTimelineItem } from './phase4'
import { applyDemoDiscussion, evaluateDemoDiscussion, makeDemoDiscussion } from './phase4Demo'
import './itinerary.css'
import './sketch-itinerary.css'

const sections = [
  { key: 'plan', icon: 'plan' },
  { key: 'notes', icon: 'notes' },
  { key: 'timeline', icon: 'timeline' },
] as const

const ticketFields = ['flight', 'seat', 'gate'] as const
type TripDates = { start: string; end: string }
type Ticket = TripDates & { country: string; items: readonly Item[] }

function useDateLabels(includeYear = false) {
  const { locale } = useT()
  const date = new Intl.DateTimeFormat(locale, { year: includeYear ? 'numeric' : undefined, month: 'short', day: 'numeric', timeZone: 'UTC' })
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' })
  return (iso: string) => {
    const value = new Date(iso)
    return { date: date.format(value), weekday: weekday.format(value) }
  }
}

type TripIconName = 'plane' | 'calendar' | 'users' | 'pin' | 'home'
const tripIconPaths: Record<TripIconName, string> = {
  plane: 'M21 12c0-.9-.9-1.5-2-1.5h-4.5L10 4H8l2.5 6.5H6L4.5 8.5H3l1 3.5-1 3.5h1.5L6 13.5h4.5L8 20h2l4.5-6.5H19c1.1 0 2-.6 2-1.5z',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.4c2 .7 3.5 2.8 3.5 5.6',
  pin: 'M12 21s-7-6.1-7-11.5a7 7 0 0 1 14 0C19 14.9 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  home: 'M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-5h4v5',
}

/** One line-icon style for the trip page: same 24px grid, 2px stroke, rounded ends. */
function TripIcon({ name, className }: { name: TripIconName; className?: string }) {
  return <svg className={'trip-icon' + (className ? ' ' + className : '')} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d={tripIconPaths[name]} />
  </svg>
}

function useShortDate() {
  const { language } = useT()
  return (iso: string) => formatShortMonthDay(iso, language)
}

function TicketDirection() {
  return <span className="ticket-direction" aria-hidden="true">
    <svg viewBox="0 0 100 34" preserveAspectRatio="none" focusable="false">
      <path className="ticket-direction-arc" d="M5 29Q50-8 95 29" />
      <path className="ticket-direction-ends" d="M5 29h.01M95 29h.01" />
    </svg>
    <TripIcon name="plane" className="ticket-direction-plane" />
  </span>
}

export function BoardingPass({ country, start, end, items, travelers, places }: Ticket & { travelers?: number; places?: number }) {
  const { t, language, locale } = useT()
  const weekday = useDateLabels()
  const shortDate = useShortDate()
  const image = countryImage(country)
  const transport = items.filter(item => item.type === 'transport')
  const fields = ticketFields.flatMap(key => {
    const value = transport.find(item => item.meta[key]?.trim())?.meta[key]?.trim()
    return value ? [{ key, value }] : []
  })
  const year = (iso: string) => iso.slice(0, 4)

  return <article className="boarding-pass" aria-label={t('boardingPass')}>
    <div className="ticket-hero">
      <Postcard code={country} />
      <h2 className="ticket-chip"><TripIcon name="plane" className="airplane" />{t('boardingPass')}</h2>
      {image && <p className="ticket-country" aria-hidden="true">
        <b>{countryName(country, locale)}</b>
        {language !== 'en' && <small>{countryName(country, 'en')}</small>}
      </p>}
    </div>
    <div className="ticket-main">
      <div className="ticket-dates">
        {([['from', start], ['to', end]] as const).map(([key, iso], index) => <div key={key} className={index ? 'ticket-end' : 'ticket-start'}>
          <span>{t(key)}</span>
          <time dateTime={iso}>
            <b>{shortDate(iso)}</b>
            <small>{weekday(iso).weekday} · {year(iso)}</small>
          </time>
        </div>)}
        <TicketDirection />
      </div>
      <dl className="ticket-fields">
        <div className="ticket-duration"><dt><TripIcon name="calendar" />{t('duration')}</dt>
          <dd>{t('days').replace('{n}', String(inclusiveDays(start, end)))}</dd>
        </div>
        {travelers ? <div className="ticket-travelers"><dt><TripIcon name="users" />{t('travelers')}</dt>
          <dd>{t('travelerCount').replace('{n}', String(travelers))}</dd></div> : null}
        {places ? <div className="ticket-places"><dt><TripIcon name="pin" />{t('placesLabel')}</dt>
          <dd>{t('placeCount').replace('{n}', String(places))}</dd></div> : null}
        {fields.map(({ key, value }) => <div key={key} className="ticket-extra"><dt>{t(key)}</dt><dd>{value}</dd></div>)}
      </dl>
      <div className="ticket-stub" aria-hidden="true">
        <span className="ticket-barcode" />
        <span className="ticket-code">{country.toUpperCase()} · {start.slice(5).replace('-', '')}</span>
      </div>
    </div>
  </article>
}

function Countdown({ start, end, confirmed, demoToday }: TripDates & { confirmed: string; demoToday?: string }) {
  const { t } = useT()
  const label = useDateLabels()
  const [today, setToday] = useState(localDate)
  useEffect(() => {
    if (demoToday) return
    const timer = window.setInterval(() => setToday(localDate()), 30_000)
    return () => window.clearInterval(timer)
  }, [demoToday])
  const { days, percent, phase } = countdown(start, end, localDate(new Date(confirmed)), demoToday ?? today)
  const countdownLabel = t(phase === 'before' ? 'countdown' : 'returnCountdown')
  const [daysLeftPrefix, daysLeftSuffix] = t(days === 1 ? 'oneDayLeft' : 'daysLeft').split('{n}')
  const digits = <strong className="flip">{String(days).split('').map((digit, index) => <span key={index}>{digit}</span>)}</strong>
  const target = phase === 'before' ? start : end
  const when = label(target)
  return <section className={'countdown countdown-' + phase} aria-label={countdownLabel}>
    <div className="countdown-top">
      <div className={phase === 'during' ? 'countdown-label countdown-days-left' : 'countdown-label'}>
        {phase === 'before' ? <>{digits}<span>{t('daysToGo')}</span></> :
          phase === 'during' ? <>{daysLeftPrefix}{digits}{daysLeftSuffix}</> :
          <span>{t(phase === 'return-today' ? 'returnToday' : 'ended')}</span>}
      </div>
      <p className="countdown-when">{t(phase === 'before' ? 'departsOn' : 'returnsOn')
        .replace('{date}', when.date + ' ' + when.weekday)}</p>
    </div>
    <div className="progress-row">
      <div className="countdown-track" role="progressbar" aria-label={countdownLabel}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <span className="countdown-fill" style={{ width: percent + '%' }} />
        <span className="countdown-marker" style={{ left: percent + '%' }}>
          <span className="percent">{percent}%</span>
          <span className="countdown-plane"><TripIcon name="plane" /></span>
        </span>
      </div>
      <div className="countdown-ends">
        <span>{t(phase === 'before' ? 'countdownFrom' : 'countdownDeparted')}</span>
        <span className="countdown-flight">{phase === 'before' ? <TripIcon name="plane" />
          : <TripIcon name="home" className="home" />}{t(phase === 'before' ? 'countdownDepart' : 'countdownReturn')}</span>
      </div>
    </div>
  </section>
}

function DayPicker({ start, end, selected, onSelect }: TripDates & {
  selected: string; onSelect: (date: string) => void
}) {
  const { t } = useT()
  const labels = useDateLabels()
  const shortDate = useShortDate()
  return <div className="day-picker" role="group" aria-label={t('tripDays')}>
    <button type="button" aria-pressed={selected === ''} onClick={() => onSelect('')}>{t('all')}</button>
    {dayTabs(start, end).map(({ date, day }) => <button type="button" key={date} aria-pressed={selected === date} onClick={() => onSelect(date)}>
      {t('day').replace('{n}', String(day))}
      <time dateTime={date} title={labels(date).date}>{shortDate(date)}<span>{labels(date).weekday}</span></time>
    </button>)}
  </div>
}

function noteItems(items: readonly Phase4Item[]): Item[] {
  return items.flatMap(item => {
    if (item.type === 'timeline' || item.type === 'budget_note') return []
    return [{ ...item, type: item.type === 'place' ? 'see' : item.type }]
  })
}

function TimelineEntries({ items, heading, compact = false, photosByItem }: {
  items: readonly Phase4Item[]; heading: string; compact?: boolean; photosByItem?: Record<string, ArrangementPhoto[]>
}) {
  const { t } = useT()
  const label = useDateLabels(true)
  const timeline = items.filter(isTimelineItem).sort((a, b) =>
    (a.day_date ?? '9999-12-31').localeCompare(b.day_date ?? '9999-12-31')
    || (a.time ?? '24:00').localeCompare(b.time ?? '24:00'))
  return <section className={'card phase4-timeline' + (compact ? ' phase4-timeline-compact' : '')}>
    <h2>{heading}</h2>
    {timeline.length ? <ol aria-label={heading}>{timeline.map(item => {
      const photos = photosByItem?.[item.id]
      const text = <>
        <strong>{item.title}</strong>
        {item.location_name && <p className="trip-note">{item.location_name}</p>}
        {item.body && <ArrangementNote className="trip-note" body={item.body} />}
      </>
      return <li key={item.id} className={photos?.length ? 'has-arrangement-photos' : undefined}>
        {(!compact || item.time) && <p className="phase4-timeline-date">{compact ? (item.time && <time dateTime={item.time}>{item.time.slice(0, 5)}</time>) : <>
          {item.day_date ? <time dateTime={item.day_date}>{label(item.day_date).date}</time>
            : t('phaseAnyDay')}{item.time && <> · <time dateTime={item.time}>{item.time.slice(0, 5)}</time></>}
        </>}</p>}
        {photos?.length ? <>
          <div className="arrangement-timeline-text">{text}</div>
          <ArrangementPhotoStack title={item.title} photos={photos} />
        </> : text}
      </li>
    })}</ol> : <p>{t('timelineEmpty')}</p>}
  </section>
}

function DailyPlan({ start, end, items, onSelect }: TripDates & { items: readonly Phase4Item[]; onSelect: (date: string) => void }) {
  const { t, language } = useT()
  const labels = useDateLabels()
  const heading = useId()
  const timeline = items.filter(isTimelineItem)
  const tabs = dayTabs(start, end)
  return <section className="card daily-plan" aria-labelledby={heading}>
    <h2 id={heading}>{t('dailyPlan')}</h2>
    <ol>{tabs.map(({ date, day }) => {
      const label = labels(date)
      const entries = timeline.filter(item => item.day_date === date)
        .sort((a, b) => (a.time ?? '24:00').localeCompare(b.time ?? '24:00'))
      const first = entries[0]
      const places = first ? [] : [...new Set(mapPlaces(items, tabs, date).map(place => place.label))]
      return <li key={date}>
        <button type="button" onClick={() => onSelect(date)}>
          <span className="daily-plan-day">{t('day').replace('{n}', String(day))}
            <small>{label.date} {label.weekday}</small></span>
          <span className="daily-plan-first">{first ? <>
            {first.time && <time dateTime={first.time}>{first.time.slice(0, 5)}</time>}
            <span>{first.title}</span>
            {entries.length > 1 && <small>{t('dailyPlanMore').replace('{n}', String(entries.length - 1))}</small>}
          </> : places.length ? <span className="daily-plan-places">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 15s5-5 5-8.5a5 5 0 0 0-10 0C3 10 8 15 8 15z" /><circle cx="8" cy="6.5" r="1.8" /></svg>
            {formatListJoin(places, language)}
          </span> : <small>{t('dailyPlanEmpty')}</small>}</span>
          <span className="daily-plan-go" aria-hidden="true">›</span>
        </button>
      </li>
    })}</ol>
  </section>
}

export function Itinerary({ title, start, end, country, confirmed, items, sample = false, actions, onReopen, reopenDisabled, saveName, demoToday, discussion, photoGroup, historyTab, archiveBack, demoArrangementPhotos, photoPreview }: Ticket & {
  title: string; confirmed: string; sample?: boolean; actions?: ReactNode; onReopen?: () => void; reopenDisabled?: boolean
  saveName?: (title: string) => Promise<void>; demoToday?: string; discussion?: DiscussionController; photoGroup?: PhotoGroup
  historyTab?: ReturnType<typeof useHistoryTab>; archiveBack?: string; demoArrangementPhotos?: ArrangementPhotoIndex; photoPreview?: PreviewPhotoWall
}) {
  const { t } = useT()
  const [activeSection, setActiveSection] = useState<typeof sections[number]['key']>('plan')
  const section = archiveBack ? 'plan' : historyTab?.open ? 'timeline' : activeSection
  const [selected, setSelected] = useState('')
  const [photoVisit] = useState(() => Math.random().toString(36).slice(2))
  const image = countryImage(country)
  const displayItems = discussion ? noteItems(discussion.snapshot.items) : items
  const realArrangementPhotos = useArrangementPhotos(sample ? undefined : photoGroup?.groupId, discussion?.snapshot)
  const arrangementPhotos = sample ? demoArrangementPhotos : realArrangementPhotos
  const selectedTimeline = discussion?.snapshot.items.filter(item => isTimelineItem(item) && item.day_date === selected) ?? []
  const dayNumber = dayTabs(start, end).find(day => day.date === selected)?.day
  const places = mapPlaces(discussion?.snapshot.items ?? [], dayTabs(start, end), selected)
  if (sample && dayNumber === 3) {
    const roca = places.findIndex(place => place.id === 'demo-place-roca')
    if (roca > 0) places.unshift(...places.splice(roca, 1))
    places.forEach((place, index) => { place.number = index + 1 })
  }
  const selectMapDay = (date: string) => {
    setSelected(date)
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.day-picker [aria-pressed=true]')?.focus())
  }
  const selectDay = (date: string) => {
    setSelected(date)
    requestAnimationFrame(() => {
      const picker = document.querySelector<HTMLElement>('.day-picker')
      picker?.scrollIntoView({ block: 'start', behavior: 'smooth' })
      picker?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({ preventScroll: true })
    })
  }
  const openReminders = () => {
    historyTab?.setOpen(false)
    setActiveSection('plan')
    setSelected('')
    requestAnimationFrame(() => {
      const list = document.querySelector<HTMLElement>('.sketch-itinerary .trip-checklist')
      if (!list) return
      list.scrollIntoView({ block: 'center', behavior: 'smooth' })
      list.classList.remove('reminder-flash')
      void list.offsetWidth
      list.classList.add('reminder-flash')
    })
  }
  const showTools = !archiveBack && (!!onReopen || !!discussion?.snapshot.reminders)
  return <div className="itinerary">
    {archiveBack && <Link className="pill trip-history-back" to={archiveBack} replace
      onClick={() => window.scrollTo(0, 0)}>{t('backToPastTrips')}</Link>}
    <header className="itinerary-heading">
      <div className="itinerary-title-row">
        {saveName && section === 'plan' ? <GroupNameEditor title={title} save={saveName} /> : <PageTitle>{title}</PageTitle>}
        {sample && <span className="sample-label">{t('sampleLabel')}</span>}
      </div>
      {showTools && <div className="itinerary-tools">
        {discussion && <ReminderBell snapshot={discussion.snapshot} onOpen={openReminders} />}
        {onReopen && <TripMenu reopenLabel={t('reopen')} onReopen={onReopen} disabled={reopenDisabled} />}
      </div>}
    </header>
    {actions}
    {section === 'plan' ? <>
      <BoardingPass country={country} start={start} end={end} items={displayItems}
        travelers={discussion?.snapshot.members.length}
        places={discussion ? new Set(discussion.snapshot.items.filter(item => item.type === 'place').map(item => item.title)).size : undefined} />
      <div className="itinerary-controls">
        <Countdown start={start} end={end} confirmed={confirmed} demoToday={demoToday} />
        <DayPicker start={start} end={end} selected={selected} onSelect={setSelected} />
      </div>
      {selected ? <div className="sketch-itinerary sketch-day">
        <div className="sketch-itinerary-side">
          <TimelineEntries items={selectedTimeline} heading={t('phaseTimelineForDay')} photosByItem={arrangementPhotos?.byItem} compact />
          <PhotoSection key={'photos:' + selected} dayDate={selected} start={start} end={end} group={photoGroup}
            visitSeed={photoVisit} demo={sample} preview={photoPreview} />
        </div>
        <details key={'map:' + selected} className="day-map-fold" open={!selectedTimeline.length && places.length > 0}>
          <summary><span>{t('dayMapToggle')}</span><small>{t('dayMapHint')}</small></summary>
          <RouteMap country={country} places={places} all={false} onDay={selectMapDay}
            illustrated dayNumber={dayNumber} sample={sample} />
        </details>
      </div> : <div className="sketch-itinerary sketch-all">
        <RouteMap key="map:all" country={country} places={places} all onDay={selectMapDay}
          illustrated dayNumber={dayNumber} sample={sample} />
        <div className="sketch-itinerary-side">
          {discussion && <DailyPlan start={start} end={end} items={discussion.snapshot.items} onSelect={selectDay} />}
          {discussion && <DirectTripLists snapshot={discussion.snapshot} perform={discussion.perform} readOnly={!!archiveBack} />}
        </div>
      </div>}
    </> : section === 'notes' ?
      (discussion ?
        <DiscussionPanel snapshot={discussion.snapshot} start={start} end={end} perform={discussion.perform} demo={sample} photosByProposal={arrangementPhotos?.byProposal} />
        : <section className="card itinerary-placeholder"><h2>{t('notes')}</h2><p>{t('phaseDiscussionUnavailable')}</p></section>)
      : <TripHistoryPanel demo={sample} />}
    <footer className="trip-footer" aria-hidden="true">{image && <img src={image} alt="" />}</footer>
    {!archiveBack && <nav className="finished-nav" aria-label={t('navigation')}>
      {sections.map(({ key, icon }) => <button type="button" key={key} aria-current={section === key ? 'page' : undefined}
        onClick={() => {
          historyTab?.setOpen(key === 'timeline')
          setActiveSection(historyTab && key === 'timeline' ? 'plan' : key)
          window.scrollTo(0, 0)
        }}><Icon name={icon} />{t(key)}</button>)}
    </nav>}
  </div>
}

export function DemoPage({ past = false }: { past?: boolean }) {
  const { t, language } = useT()
  const photoPreview = usePreviewPhotoWall(!past && import.meta.env.VITE_TRIPMATE_PRIVATE_PHOTO_PREVIEW === 'true')
  const archiveBack = useArchiveBack('/demo')
  const historyTab = useHistoryTab()
  const [started] = useState(Date.now)
  const [demoName, setDemoName] = useState('')
  const [demoPlanning, setDemoPlanning] = useState(false)
  const [now, setNow] = useState(started)
  const previewPhotoUrls = useRef(new Set<string>())
  useEffect(() => {
    const urls = previewPhotoUrls.current
    return () => { for (const url of urls) URL.revokeObjectURL(url); urls.clear() }
  }, [])
  const [actions, setActions] = useState<{ action: DiscussionAction; at: number; photos: ArrangementPhoto[] }[]>([])
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  async function perform(action: DiscussionAction) {
    const at = Date.now()
    const photos = action.kind === 'add' && action.files?.length
      ? await Promise.all(action.files.map(async file => {
        const { inspectOriginalPhoto } = await import('./photos/originalPhoto')
        const { blob, width, height } = await inspectOriginalPhoto(file)
        const url = URL.createObjectURL(blob)
        previewPhotoUrls.current.add(url)
        return { id: crypto.randomUUID(), url, width, height }
      })) : []
    const storedAction = action.kind === 'add' ? { kind: action.kind, entry: action.entry } : action
    setActions(current => [...current, { action: storedAction, at, photos }])
    setNow(Date.now())
    return true
  }
  const requestedToday = past ? null : new URLSearchParams(window.location.search).get('today')
  const demoToday = requestedToday && isIsoDate(requestedToday) ? requestedToday : undefined
  const start = past ? demoPastTrip.start : '2026-12-15'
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
  const sampleImages = demoPhotos(shiftDate(start, 2), start, language).slice(0, 3).flatMap(photo =>
    photo.url ? [{ id: photo.id, url: photo.url, width: photo.width, height: photo.height }] : [])
  const allDemoPhotos: Record<string, ArrangementPhoto[]> = { 'demo-cascais-time-1': sampleImages, 'demo-douro-cruise': sampleImages }
  actions.forEach((action, index) => {
    if (action.photos.length) allDemoPhotos['demo-user-entry-' + index] = action.photos
  })
  const demoArrangementPhotos = {
    byItem: Object.fromEntries(snapshot.items.flatMap(item => allDemoPhotos[item.id] ? [[item.id, allDemoPhotos[item.id]]] : [])),
    byProposal: Object.fromEntries(snapshot.proposals.flatMap(item => allDemoPhotos[item.id] ? [[item.id, allDemoPhotos[item.id]]] : [])),
  }
  const title = (!past && demoName) || t(past ? 'demoPastTitle' : 'demoTitle')
  if (!past && demoPlanning) return <>
    <PageTitle>{title}</PageTitle>
    <Card className="trip-panel">
      <h2>{t('reopen')}</h2>
      <p>{t('demoReopenInfo')}</p>
      <PillButton onClick={() => setDemoPlanning(false)}>{t('demoBackToPlan')}</PillButton>
    </Card>
  </>
  return (
    <>
      {!past && (
        <Link className="pill page-back-link" to="/">
          <svg className="back-arrow-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
          <span>{t('backHome')}</span>
        </Link>
      )}
      <Itinerary historyTab={historyTab} photoPreview={photoPreview} demoArrangementPhotos={demoArrangementPhotos} archiveBack={past ? archiveBack : undefined} title={title} country="PT"
        saveName={past ? undefined : async next => { setDemoName(next) }}
        onReopen={past ? undefined : () => setDemoPlanning(true)}
        start={start} end={past ? demoPastTrip.end : shiftDate(start, 6)}
        confirmed={past ? demoPastTrip.confirmed : '2026-11-21T12:00:00'} items={items} sample demoToday={demoToday}
        discussion={{ snapshot, perform }} />
    </>
  )
}

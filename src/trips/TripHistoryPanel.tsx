import { useEffect, useId, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { Icon } from '../components/Icon'
import { PillButton } from '../components/Shell'
import { useT } from '../i18n/Language'
import { listPastTrips } from './api'
import { countryName } from './countries'
import { localDate } from './dates'
import { completedTrips, demoPastTrip, type TripHistoryEntry } from './tripHistory'

export function TripHistoryPanel({ demo }: { demo: boolean }) {
  const { pathname } = useLocation()
  const { t, language } = useT()
  const title = useId()
  const [result, setResult] = useState<TripHistoryEntry[] | 'error'>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (demo) return
    let active = true
    listPastTrips().then(
      trips => { if (active) setResult(trips) },
      () => { if (active) setResult('error') },
    )
    return () => { active = false }
  }, [attempt, demo])

  const entries = demo ? completedTrips([{ ...demoPastTrip, title: t('demoPastTitle') }], localDate()) : result
  const dates = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'UTC' })
  return <section className="card trip-history" aria-labelledby={title}>
    <h2 id={title}>{t('tripHistory')}</h2>
    <p>{t('tripHistoryIntro')}</p>
    {!entries ? <p role="status">{t('loading')}</p>
      : entries === 'error' ? <>
        <p role="alert">{t('tripHistoryError')}</p>
        <PillButton onClick={() => { setResult(undefined); setAttempt(value => value + 1) }}>{t('tryAgain')}</PillButton>
      </> : !entries.length ? <p>{t('tripHistoryEmpty')}</p>
      : <ul className="trip-history-list">{entries.map(trip => <li key={trip.id}>
        <Link className="trip-history-link" to={trip.to} state={{ historyFrom: pathname }}
          onClick={() => window.scrollTo(0, 0)}>
          <Icon name="plan" />
          <span className="trip-history-details">
            <strong>{trip.title}</strong>
            <span>{countryName(trip.country, language)}</span>
            <span className="trip-history-dates">
              <time dateTime={trip.start}>{dates.format(new Date(trip.start))}</time>
              <span aria-hidden="true">–</span>
              <time dateTime={trip.end}>{dates.format(new Date(trip.end))}</time>
            </span>
          </span>
          <span className="trip-history-open">{t('openPastTrip')}</span>
        </Link>
      </li>)}</ul>}
  </section>
}

import { useRef } from 'react'
import { useT } from '../i18n/Language'
import type { MessageKey } from '../i18n/zh'

const parts = [
  { name: 'year', label: 'dateYear', shape: 'YYYY' },
  { name: 'month', label: 'dateMonth', shape: 'MM' },
  { name: 'day', label: 'dateDay', shape: 'DD' },
] as const

type Endpoint = 'start' | 'end'

function DateFields({ endpoint, label }: { endpoint: Endpoint; label: MessageKey }) {
  const { t } = useT()
  const inputs = useRef<(HTMLInputElement | null)[]>([])
  return <fieldset className="date-fields">
    <legend>{t(label)}</legend>
    <div className="date-parts">
      {parts.map(({ name, label, shape }, index) => <label key={name}>
        {t(label)}
        <input
          ref={(input) => { inputs.current[index] = input }}
          name={`${endpoint}-${name}`}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={shape.length}
          placeholder={shape}
          defaultValue={name === 'year' ? String(new Date().getFullYear()) : ''}
          onFocus={(event) => event.currentTarget.select()}
          onChange={({ currentTarget: input }) => {
            input.value = input.value.replace(/[^0-9]/g, '').slice(0, shape.length)
            if (input.value.length === shape.length) inputs.current[index + 1]?.focus()
          }}
        />
      </label>)}
    </div>
  </fieldset>
}

export function DateRange({ label }: { label: MessageKey }) {
  const { t } = useT()
  return <fieldset className="date-range">
    <legend>{t(label)}</legend>
    <DateFields endpoint="start" label="dateStart" />
    <DateFields endpoint="end" label="dateEnd" />
  </fieldset>
}

function readDate(value: (key: string) => string, endpoint: Endpoint) {
  const [year, month, day] = parts.map(({ name }) => value(`${endpoint}-${name}`))
  // The prefilled year alone leaves an optional date empty.
  if (!month && !day) return ''
  if (!/^[0-9]{4}$/.test(year) || year === '0000' ||
      !/^[0-9]{1,2}$/.test(month) || !/^[0-9]{1,2}$/.test(day)) return null

  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
  const parsed = new Date(iso)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso ? iso : null
}

export function readDateRange(value: (key: string) => string): { error: MessageKey } | { dates: string } {
  const start = readDate(value, 'start')
  const end = readDate(value, 'end')
  if (start === null) return { error: 'invalidStartDate' }
  if (end === null) return { error: 'invalidEndDate' }
  if (end && !start) return { error: 'missingStartDate' }
  if (end && end < start) return { error: 'endBeforeStart' }
  return { dates: end ? `${start}/${end}` : start }
}

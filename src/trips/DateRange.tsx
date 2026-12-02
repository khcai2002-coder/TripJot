import { useId, useRef, useState } from 'react'
import { useT } from '../i18n/Language'
import type { MessageKey } from '../i18n/zh'

const parts = [
  { name: 'year', label: 'dateYear', shape: 'YYYY' },
  { name: 'month', label: 'dateMonth', shape: 'MM' },
  { name: 'day', label: 'dateDay', shape: 'DD' },
] as const

type Endpoint = 'start' | 'end'

type DateErrors = Partial<Record<Endpoint, MessageKey>>

function DateFields({ endpoint, label, error, onEdit }: {
  endpoint: Endpoint; label: MessageKey; error?: MessageKey; onEdit: (endpoint: Endpoint) => void
}) {
  const { t } = useT()
  const errorId = useId()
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
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={shape.length}
          placeholder={shape}
          defaultValue={name === 'year' ? String(new Date().getFullYear()) : ''}
          onFocus={(event) => event.currentTarget.select()}
          onChange={({ currentTarget: input }) => {
            onEdit(endpoint)
            input.value = input.value.replace(/[^0-9]/g, '').slice(0, shape.length)
            if (input.value.length === shape.length) inputs.current[index + 1]?.focus()
          }}
        />
      </label>)}
    </div>
    {error && <p id={errorId} role="alert">{t(error)}</p>}
  </fieldset>
}

export function DateRange({ label, errors, onEdit }: {
  label: MessageKey; errors: DateErrors; onEdit: (endpoint: Endpoint) => void
}) {
  const { t } = useT()
  return <fieldset className="date-range">
    <legend>{t(label)}</legend>
    <DateFields endpoint="start" label="dateStart" error={errors.start} onEdit={onEdit} />
    <DateFields endpoint="end" label="dateEnd" error={errors.end} onEdit={onEdit} />
  </fieldset>
}

function readDate(value: (key: string) => string, endpoint: Endpoint, edited: boolean) {
  const [year, month, day] = parts.map(({ name }) => value(`${endpoint}-${name}`))
  if (!edited && !month && !day) return { iso: '' }
  if (year.length < 4 || !month || !day) {
    return { error: endpoint === 'start' ? 'incompleteStartDate' : 'incompleteEndDate' } as const
  }

  if (!/^[0-9]{4}$/.test(year) || year === '0000' ||
      !/^[0-9]{1,2}$/.test(month) || !/^[0-9]{1,2}$/.test(day)) {
    return { error: endpoint === 'start' ? 'invalidStartDate' : 'invalidEndDate' } as const
  }
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
  const parsed = new Date(iso)
  if (Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso) {
    return { iso }
  }
  return { error: endpoint === 'start' ? 'invalidStartDate' : 'invalidEndDate' } as const
}

export function useDateRange() {
  const edited = useRef(new Set<Endpoint>())
  const [errors, setErrors] = useState<DateErrors>({})

  function read(value: (key: string) => string) {
    const start = readDate(value, 'start', edited.current.has('start'))
    const end = readDate(value, 'end', edited.current.has('end'))
    if (start.error || end.error) {
      setErrors({ start: start.error, end: end.error })
      return null
    }
    if (end.iso && !start.iso) {
      setErrors({ start: 'missingStartDate' })
      return null
    }
    if (end.iso && end.iso < start.iso) {
      setErrors({ end: 'endBeforeStart' })
      return null
    }
    setErrors({})
    return end.iso ? `${start.iso}/${end.iso}` : start.iso
  }

  return {
    errors,
    onEdit: (endpoint: Endpoint) => { edited.current.add(endpoint) },
    read,
    reset: () => {
      edited.current.clear()
      setErrors({})
    },
  }
}

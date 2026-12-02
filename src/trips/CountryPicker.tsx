import { useId, useMemo, useState } from 'react'
import { useT } from '../i18n/Language'
import { countries } from './countries'

export function CountryPicker({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  const { t, language } = useT()
  const id = useId()
  const [query, setQuery] = useState('')
  const options = useMemo(() => countries(language), [language])
  const needle = query.trim().toLocaleLowerCase(language)
  const matches = options.filter(({ code, name }) =>
    code === value || code.toLowerCase().includes(needle) || name.toLocaleLowerCase(language).includes(needle))

  return <div className="country-picker">
    <label htmlFor={id}>{t('searchCountries')}</label>
    <input id={id} value={query} onChange={event => setQuery(event.target.value)} type="search" />
    <label>{t('country')}
      <select value={value} onChange={event => onChange(event.target.value)} required>
        <option value="">{t('chooseCountry')}</option>
        {matches.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
      </select>
    </label>
    {!matches.length && <p role="status">{t('noCountries')}</p>}
  </div>
}

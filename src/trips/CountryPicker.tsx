import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type Ref } from 'react'
import { useT } from '../i18n/Language'
import { countries } from './countries'

function searchText(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

export function CountryPicker({ value, onChange, inputRef, invalid }: {
  value: string; onChange: (code: string) => void; inputRef: Ref<HTMLInputElement>; invalid: boolean
}) {
  const { t, language } = useT()
  const id = useId()
  const listboxId = id + '-list'
  const errorId = id + '-error'
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [highlighted, setHighlighted] = useState('')
  const activeOption = useRef<HTMLLIElement>(null)
  const options = useMemo(() => {
    const english = new Intl.DisplayNames('en', { type: 'region' })
    return countries(language).map(({ code, name }) => ({
      code, name, searchable: [code, name, english.of(code) ?? code].map(searchText),
    }))
  }, [language])
  const needle = searchText(query.trim())
  const matches = options.filter(({ searchable }) => searchable.some(text => text.includes(needle)))
  const activeIndex = open ? matches.findIndex(({ code }) => code === highlighted) : -1
  const activeId = activeIndex >= 0 ? listboxId + '-' + matches[activeIndex].code : undefined
  const selected = options.find(({ code }) => code === value)

  useEffect(() => {
    if (activeId) activeOption.current?.scrollIntoView?.({ block: 'nearest' })
  }, [activeId])

  function close() {
    setOpen(false)
    setHighlighted('')
  }

  function select(code: string) {
    onChange(code)
    setQuery('')
    close()
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        event.preventDefault()
        setOpen(true)
        if (!matches.length) return
        const step = event.key === 'ArrowDown' ? 1 : -1
        const index = activeIndex < 0 && step < 0
          ? matches.length - 1
          : (activeIndex + step + matches.length) % matches.length
        setHighlighted(matches[index].code)
        break
      }
      case 'Enter':
        if (activeIndex < 0) return
        event.preventDefault()
        select(matches[activeIndex].code)
        break
      case 'Escape':
        if (!open) return
        event.preventDefault()
        event.stopPropagation()
        close()
        break
    }
  }

  return <div className="country-picker">
    <label id={id + '-label'} htmlFor={id}>{t('country')}</label>
    <input id={id} ref={inputRef} type="text" role="combobox" autoComplete="off" autoCorrect="off" spellCheck={false}
      aria-autocomplete="list" aria-expanded={open} aria-controls={open ? listboxId : undefined}
      aria-activedescendant={activeId} aria-required="true" aria-invalid={invalid || undefined}
      aria-describedby={invalid ? errorId : undefined}
      placeholder={t('chooseCountry')} value={selected?.name ?? query}
      onFocus={() => setOpen(true)} onClick={event => {
        if (selected) event.currentTarget.select()
        setOpen(true)
      }} onBlur={close}
      onKeyDown={handleKey}
      onChange={event => {
        setQuery(event.target.value)
        if (value) onChange('')
        setHighlighted('')
        setOpen(true)
      }} />
    {invalid && <p id={errorId} role="alert">{t('countryRequired')}</p>}
    {open && <>
      <ul className="country-options" id={listboxId} role="listbox" aria-labelledby={id + '-label'}>
        {matches.map(({ code, name }) => {
          const optionId = listboxId + '-' + code
          return <li key={code} id={optionId} role="option" aria-selected={code === value}
            ref={optionId === activeId ? activeOption : undefined}
            data-active={optionId === activeId || undefined}
            onMouseDown={event => event.preventDefault()} onClick={() => select(code)}>{name}</li>
        })}
      </ul>
      {!matches.length && <p role="status">{t('noCountries')}</p>}
    </>}
  </div>
}

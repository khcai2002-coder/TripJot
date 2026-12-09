import { useEffect, useId, useRef, useState } from 'react'
import { useT } from '../i18n/Language'
import { getLanguageMeta, SUPPORTED_LANGUAGES, type Language } from '../i18n/locale'

export function LanguagePicker() {
  const { language, setLanguage, t } = useT()
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const current = getLanguageMeta(language)

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  function choose(code: Language) {
    setLanguage(code)
    setOpen(false)
    triggerRef.current?.focus()
  }

  return (
    <div className="language-picker" ref={rootRef}>
      <button
        ref={triggerRef}
        className="pill language-toggle"
        type="button"
        aria-label={t('chooseLanguage') + ' · ' + current.nativeName}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <svg className="language-globe" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <circle cx="12" cy="12" r="9" />
          <path d="M3.6 9h16.8M3.6 15h16.8M12 3a13.5 13.5 0 0 1 0 18M12 3a13.5 13.5 0 0 0 0 18" />
        </svg>
        <span>{current.shortLabel}</span>
        <svg className="language-chevron" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="m7 10 5 5 5-5" />
        </svg>
      </button>
      {open && (
        <div
          id={menuId}
          className="language-menu"
          role="menu"
          aria-label={t('chooseLanguage')}
        >
          {SUPPORTED_LANGUAGES.map((item) => {
            const active = item.code === language
            return (
              <button
                key={item.code}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                lang={item.htmlLang}
                className={active ? 'language-option is-active' : 'language-option'}
                onClick={() => choose(item.code)}
              >
                <span className="language-option-name">{item.nativeName}</span>
                <span className="language-option-check" aria-hidden="true">{active ? '✓' : ''}</span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

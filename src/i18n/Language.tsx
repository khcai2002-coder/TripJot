import { createContext, use, useEffect, useState, type ReactNode } from 'react'
import { en } from './en'
import { ja } from './ja'
import { ko } from './ko'
import { getLanguageMeta, nextLanguage, normalizeStoredLanguage, type Language } from './locale'
import { ms } from './ms'
import { zh, type Dictionary, type MessageKey } from './zh'
import { zhTW } from './zhTW'

export const dictionaries: Record<Language, Dictionary> = {
  zh,
  'zh-TW': zhTW,
  en,
  ja,
  ko,
  ms,
}

export type { Language } from './locale'
const storageKey = 'tripmate-language'

function readLanguage(): Language {
  try {
    return normalizeStoredLanguage(localStorage.getItem(storageKey))
  } catch {
    return 'zh'
  }
}

const LanguageContext = createContext<{
  language: Language
  locale: string
  setLanguage: (language: Language) => void
  toggleLanguage: () => void
  t: (key: MessageKey) => string
} | null>(null)

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(readLanguage)
  const dictionary = dictionaries[language]
  const meta = getLanguageMeta(language)

  useEffect(() => {
    document.documentElement.lang = meta.htmlLang
    document.title = dictionary.documentTitle
    try {
      localStorage.setItem(storageKey, language)
    } catch {
      // The current session can still switch languages when storage is unavailable.
    }
  }, [dictionary, language, meta.htmlLang])

  return (
    <LanguageContext.Provider value={{
      language,
      locale: meta.intlLocale,
      setLanguage,
      toggleLanguage: () => setLanguage(nextLanguage),
      t: (key) => dictionary[key],
    }}>
      {children}
    </LanguageContext.Provider>
  )
}

export function useT() {
  const context = use(LanguageContext)
  if (!context) throw new Error('useT requires a LanguageProvider')
  return context
}

import { createContext, use, useEffect, useState, type ReactNode } from 'react'
import { en } from './en'
import { zh, type MessageKey } from './zh'

const dictionaries = { zh, en }
type Language = keyof typeof dictionaries
const storageKey = 'tripmate-language'

function readLanguage(): Language {
  try {
    return localStorage.getItem(storageKey) === 'en' ? 'en' : 'zh'
  } catch {
    return 'zh'
  }
}

const LanguageContext = createContext<{
  language: Language
  toggleLanguage: () => void
  t: (key: MessageKey) => string
} | null>(null)

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState(readLanguage)
  const dictionary = dictionaries[language]

  useEffect(() => {
    document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en'
    document.title = dictionary.documentTitle
    try {
      localStorage.setItem(storageKey, language)
    } catch {
      // The current session can still switch languages when storage is unavailable.
    }
  }, [dictionary, language])

  return (
    <LanguageContext.Provider value={{
      language,
      toggleLanguage: () => setLanguage((current) => current === 'zh' ? 'en' : 'zh'),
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

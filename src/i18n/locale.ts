export const SUPPORTED_LANGUAGES = [
  {
    code: 'zh',
    htmlLang: 'zh-CN',
    intlLocale: 'zh-CN',
    mapLang: 'zh',
    shortLabel: '简中',
    nativeName: '简体中文',
  },
  {
    code: 'zh-TW',
    htmlLang: 'zh-TW',
    intlLocale: 'zh-TW',
    mapLang: 'zh',
    shortLabel: '繁中',
    nativeName: '繁體中文',
  },
  {
    code: 'en',
    htmlLang: 'en',
    intlLocale: 'en',
    mapLang: 'en',
    shortLabel: 'EN',
    nativeName: 'English',
  },
  {
    code: 'ja',
    htmlLang: 'ja',
    intlLocale: 'ja',
    mapLang: 'ja',
    shortLabel: '日本語',
    nativeName: '日本語',
  },
  {
    code: 'ko',
    htmlLang: 'ko',
    intlLocale: 'ko',
    mapLang: 'ko',
    shortLabel: '한국어',
    nativeName: '한국어',
  },
  {
    code: 'ms',
    htmlLang: 'ms',
    intlLocale: 'ms',
    mapLang: 'ms',
    shortLabel: 'BM',
    nativeName: 'Bahasa Melayu',
  },
] as const

export type LanguageMeta = (typeof SUPPORTED_LANGUAGES)[number]
export type Language = LanguageMeta['code']

const metaByCode: Record<Language, LanguageMeta> = Object.fromEntries(
  SUPPORTED_LANGUAGES.map((item) => [item.code, item]),
) as Record<Language, LanguageMeta>

export function isSupportedLanguage(value: string | null | undefined): value is Language {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(metaByCode, value)
}

export function normalizeStoredLanguage(value: string | null | undefined): Language {
  return isSupportedLanguage(value) ? value : 'zh'
}

export function getLanguageMeta(language: Language): LanguageMeta {
  return metaByCode[language] ?? metaByCode.zh
}

export function nextLanguage(current: Language): Language {
  const index = SUPPORTED_LANGUAGES.findIndex((item) => item.code === current)
  return SUPPORTED_LANGUAGES[(index + 1) % SUPPORTED_LANGUAGES.length].code
}

export function formatListJoin(items: readonly string[], language: Language): string {
  const separator = language === 'zh' || language === 'zh-TW' || language === 'ja' ? '、' : ', '
  return items.join(separator)
}

export function formatDayLabel(day: number, language: Language): string {
  switch (language) {
    case 'zh':
    case 'zh-TW':
      return `第${day}天`
    case 'ja':
      return `${day}日目`
    case 'ko':
      return `${day}일차`
    case 'ms':
      return `Hari ${day}`
    case 'en':
    default:
      return `Day ${day}`
  }
}

export function formatShortMonthDay(iso: string, language: Language): string {
  const locale = getLanguageMeta(language).intlLocale
  const formatted = new Intl.DateTimeFormat(locale, {
    month: 'numeric',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(iso))
  return formatted.replace(/[月]/, '/').replace(/日$/, '')
}

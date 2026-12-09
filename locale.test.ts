import assert from 'node:assert/strict'
import test from 'node:test'
import { en } from './src/i18n/en'
import { ja } from './src/i18n/ja'
import { ko } from './src/i18n/ko'
import {
  formatDayLabel,
  formatListJoin,
  formatShortMonthDay,
  getLanguageMeta,
  isSupportedLanguage,
  nextLanguage,
  normalizeStoredLanguage,
  SUPPORTED_LANGUAGES,
} from './src/i18n/locale'
import { ms } from './src/i18n/ms'
import { zh } from './src/i18n/zh'
import { zhTW } from './src/i18n/zhTW'

test('recognizes and normalizes all supported language codes', () => {
  for (const item of SUPPORTED_LANGUAGES) {
    assert.equal(isSupportedLanguage(item.code), true)
    assert.equal(normalizeStoredLanguage(item.code), item.code)
  }
  assert.equal(isSupportedLanguage('fr'), false)
  assert.equal(normalizeStoredLanguage('unknown'), 'zh')
  assert.equal(normalizeStoredLanguage(null), 'zh')
})

test('nextLanguage cycles cleanly through all supported languages', () => {
  let current = SUPPORTED_LANGUAGES[0].code
  const seen = new Set([current])
  for (let i = 1; i < SUPPORTED_LANGUAGES.length; i++) {
    current = nextLanguage(current)
    seen.add(current)
  }
  assert.equal(seen.size, SUPPORTED_LANGUAGES.length)
  assert.equal(nextLanguage(current), SUPPORTED_LANGUAGES[0].code)
})

test('formats day labels and list separators per locale', () => {
  assert.equal(formatDayLabel(3, 'zh'), '第3天')
  assert.equal(formatDayLabel(3, 'zh-TW'), '第3天')
  assert.equal(formatDayLabel(3, 'en'), 'Day 3')
  assert.equal(formatDayLabel(3, 'ja'), '3日目')
  assert.equal(formatDayLabel(3, 'ko'), '3일차')
  assert.equal(formatDayLabel(3, 'ms'), 'Hari 3')

  assert.equal(formatListJoin(['A', 'B'], 'zh'), 'A、B')
  assert.equal(formatListJoin(['A', 'B'], 'ja'), 'A、B')
  assert.equal(formatListJoin(['A', 'B'], 'en'), 'A, B')
  assert.equal(formatListJoin(['A', 'B'], 'ko'), 'A, B')
  assert.equal(formatListJoin(['A', 'B'], 'ms'), 'A, B')
})

test('formats short month/day cleanly across locales', () => {
  assert.equal(formatShortMonthDay('2026-12-28', 'zh'), '12/28')
  assert.equal(formatShortMonthDay('2027-01-03', 'en'), '1/3')
  assert.equal(formatShortMonthDay('2026-12-28', 'ja'), '12/28')
  assert.ok(formatShortMonthDay('2026-12-28', 'ko').includes('12'))
  assert.ok(formatShortMonthDay('2026-12-28', 'ms').includes('28'))
})

test('every language dictionary has identical message keys and non-empty strings', () => {
  const expectedKeys = Object.keys(zh).sort()
  const all = { zh, 'zh-TW': zhTW, en, ja, ko, ms }
  for (const [code, dict] of Object.entries(all)) {
    assert.deepEqual(Object.keys(dict).sort(), expectedKeys, `Key mismatch in ${code}`)
    for (const [key, value] of Object.entries(dict)) {
      if (key === 'appSubtitle') continue
      assert.ok(typeof value === 'string' && value.trim().length > 0, `Empty translation for ${code}.${key}`)
    }
    const meta = getLanguageMeta(code as keyof typeof all)
    assert.equal(meta.code, code)
  }
})

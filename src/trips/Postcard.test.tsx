// @vitest-environment jsdom

import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { LanguageProvider } from '../i18n/Language'
import { Postcard } from './Postcard'

afterEach(cleanup)

test.each([
  ['AU', true], ['CH', true], ['CN', true], ['DE', true], ['EG', true], ['ES', true],
  ['FR', true], ['GB', true], ['GR', true], ['HK', true], ['ID', true], ['IN', true],
  ['IT', true], ['JP', true], ['KR', true], ['MY', true], ['PT', true], ['SG', true],
  ['TH', true], ['TR', true], ['TW', true], ['US', true], ['VN', true], ['NZ', false],
])('renders the correct postcard and country-name overlay for %s', (code, hasImage) => {
  const { container } = render(<LanguageProvider><Postcard code={code} /></LanguageProvider>)
  expect(Boolean(container.querySelector('.postcard img'))).toBe(hasImage)
  expect(Boolean(container.querySelector('.postcard-art'))).toBe(!hasImage)
  expect(Boolean(container.querySelector('.postcard-country'))).toBe(!hasImage)
  expect(container.querySelector('.barcode')).toBeNull()
  if (hasImage) {
    expect(container.querySelector('.postcard')?.children).toHaveLength(1)
  }
})

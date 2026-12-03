// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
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


// jsdom lacks native dialog methods; Chromium separately verifies Escape and the top layer.
const dialogPrototype = HTMLDialogElement.prototype
if (!dialogPrototype.showModal) {
  Object.defineProperties(dialogPrototype, {
    showModal: { value(this: HTMLDialogElement) { this.open = true } },
    close: { value(this: HTMLDialogElement) { this.open = false } },
  })
}

test.each(['escape', 'backdrop', 'image', 'button'])('closes the country lightbox via %s and restores focus', method => {
  localStorage.setItem('tripmate-language', 'zh')
  render(<LanguageProvider><Postcard code="JP" /></LanguageProvider>)
  const trigger = screen.getByRole('button', { name: '放大查看国家图片' })
  expect(trigger).toHaveAttribute('aria-haspopup', 'dialog')
  fireEvent.click(trigger)

  const dialog = screen.getByRole('dialog', { name: '日本' })
  const close = within(dialog).getByRole('button', { name: '关闭图片' })
  expect(dialog).toHaveAttribute('aria-modal', 'true')
  expect(dialog).toHaveAttribute('open')
  expect(close).toHaveFocus()
  expect(within(dialog).getByRole('img', { name: '日本' })).toHaveAttribute('src', trigger.querySelector('img')?.getAttribute('src'))

  if (method === 'escape') fireEvent(dialog, new Event('cancel', { cancelable: true }))
  if (method === 'backdrop') fireEvent.click(dialog)
  if (method === 'image') fireEvent.click(within(dialog).getByRole('img'))
  if (method === 'button') fireEvent.click(close)
  expect(dialog).not.toHaveAttribute('open')
  expect(trigger).toHaveFocus()
})

// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { LanguageProvider } from '../../i18n/Language'
import { ArrangementPhotoStack } from './ArrangementPhotoStack'

const pictures = ['one', 'two', 'three'].map(id => ({ id, url: '/' + id + '.webp', width: 640, height: 480 }))

afterEach(() => { cleanup(); vi.restoreAllMocks() })

test('multiple photos form a stack, can swipe to another photo and expand it with keyboard navigation', () => {
  const view = render(<LanguageProvider><ArrangementPhotoStack title="罗卡角" photos={pictures} /></LanguageProvider>)
  const native = view.container.querySelector('dialog')!
  native.showModal = vi.fn(() => native.setAttribute('open', ''))
  native.close = vi.fn(() => native.removeAttribute('open'))
  const photo = screen.getByRole('button', { name: '放大照片：罗卡角（1 / 3）' })
  expect(photo.querySelectorAll('img')).toHaveLength(3)
  fireEvent.touchStart(photo, { touches: [{ clientX: 110, clientY: 40 }] })
  fireEvent.touchEnd(photo, { changedTouches: [{ clientX: 45, clientY: 40 }] })
  expect(photo).toHaveAccessibleName('放大照片：罗卡角（2 / 3）')
  fireEvent.click(photo)
  const dialog = screen.getByRole('dialog', { name: '罗卡角' })
  expect(within(dialog).getByRole('img')).toHaveAttribute('src', '/two.webp')
  fireEvent.keyDown(dialog, { key: 'ArrowRight' })
  expect(within(dialog).getByRole('img')).toHaveAttribute('src', '/three.webp')
  fireEvent.keyDown(dialog, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(photo).toHaveFocus()
})

test('one photo has no unused navigation controls and no photos render nothing', () => {
  const view = render(<LanguageProvider><ArrangementPhotoStack title="罗卡角" photos={pictures.slice(0, 1)} /></LanguageProvider>)
  const trigger = screen.getByRole('button', { name: '放大照片：罗卡角（1 / 1）' })
  expect(trigger.querySelectorAll('img')).toHaveLength(1)
  view.rerender(<LanguageProvider><ArrangementPhotoStack title="罗卡角" photos={[]} /></LanguageProvider>)
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})

// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { LanguageProvider } from '../../i18n/Language'
import { PhotoGallery, selectPhotoFrames } from './PhotoGallery'
import type { PhotoView } from './photoTypes'

const dayDate = '2026-12-15'
const start = dayDate
const end = '2026-12-17'
const local = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"/%3E'
const members = [{ id: 'me', display_name: 'Ming' }, { id: 'peer', display_name: '佳怡' }]

function photo(index: number, day = dayDate, uploader = 'peer'): PhotoView {
  return { id: String(index), group_id: 'group', day_date: day, uploader_member_id: uploader,
    storage_path: 'group/day/' + index + '.webp', width: 800, height: 600,
    created_at: '2026-12-15T00:00:00Z', url: local }
}

function setup(props: Partial<Parameters<typeof PhotoGallery>[0]> = {}, zh = false) {
  localStorage.setItem('tripmate-language', zh ? 'zh' : 'en')
  return render(<LanguageProvider><PhotoGallery dayDate={dayDate} start={start} end={end}
    members={members} memberId="me" creatorMemberId={null} visitSeed="same-visit"
    photos={[photo(1), photo(2, dayDate, 'me'), photo(3), photo(4, '2026-12-16')]} {...props} /></LanguageProvider>)
}

function open() {
  const trigger = screen.getByRole('button', { name: 'Open day gallery 1' })
  trigger.focus()
  fireEvent.click(trigger)
  return { trigger, dialog: screen.getByRole('dialog', { name: 'Trip photo gallery' }) }
}

beforeEach(() => {
  vi.spyOn(history, 'pushState').mockImplementation(() => {})
  vi.spyOn(history, 'back').mockImplementation(() => {})
  // JSDOM has the element but cannot create a native modal/top layer.
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true, value(this: HTMLDialogElement) { this.setAttribute('open', '') },
  })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true, value(this: HTMLDialogElement) { this.removeAttribute('open') },
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
})

test('visit frame selection is stable, unique, and does not mutate the input', () => {
  const photos = [photo(4), photo(1), photo(3), photo(2), photo(0)]
  const first = selectPhotoFrames(photos, 'one')
  expect(first).toEqual(selectPhotoFrames([...photos].reverse(), 'one'))
  expect(new Set(first.map(item => item.id)).size).toBe(3)
  expect(first.map(item => item.id)).not.toEqual(selectPhotoFrames(photos, 'other-visit').map(item => item.id))
  expect(photos.map(item => item.id)).toEqual(['4', '1', '3', '2', '0'])
})

test('opens only current-day photos, starts on the close button, supports arrow keys and restores focus on Escape', () => {
  setup()
  const { trigger, dialog } = open()
  const close = within(dialog).getByRole('button', { name: 'Close photo gallery' })
  expect(close).toHaveFocus()
  expect(within(dialog).getAllByRole('button', { name: /^Open photo [123]$/ })).toHaveLength(3)
  expect(within(dialog).queryByRole('button', { name: 'Open photo 4' })).not.toBeInTheDocument()
  expect(within(dialog).getAllByText('佳怡')).not.toHaveLength(0)
  fireEvent.click(within(dialog).getByRole('button', { name: 'Open photo 1' }))
  expect(within(dialog).getByText('1 / 3')).toBeVisible()
  fireEvent.keyDown(dialog, { key: 'ArrowRight' })
  expect(within(dialog).getByText('2 / 3')).toBeVisible()
  fireEvent.keyDown(dialog, { key: 'ArrowLeft' })
  expect(within(dialog).getByText('1 / 3')).toBeVisible()
  const stage = dialog.querySelector('.trip-photo-focus-image')
  expect(stage).not.toBeNull()
  if (!stage) throw new Error('missing swipe surface')
  fireEvent.touchStart(stage, { touches: [{ clientX: 140, clientY: 20 }] })
  fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 45, clientY: 18 }] })
  expect(within(dialog).getByText('2 / 3')).toBeVisible()
  fireEvent.keyDown(dialog, { key: 'Escape' })
  expect(dialog).not.toBeVisible()
  expect(trigger).toHaveFocus()
})

test('a browser back event closes the dialog and restores focus; demo has no upload', () => {
  setup({ photos: [], demo: true })
  const { trigger, dialog } = open()
  expect(within(dialog).getByText(/Uploads are disabled in the demo/)).toBeVisible()
  expect(within(dialog).getByRole('button', { name: 'Choose photo files' })).toBeDisabled()
  expect(within(dialog).getAllByRole('button', { name: /^Open photo / }).length).toBeGreaterThan(0)
  expect(within(dialog).getByRole('link', { name: 'Download photo 1' })).toHaveAttribute('download')
  fireEvent.popState(window, { state: null })
  expect(dialog).not.toBeVisible()
  expect(trigger).toHaveFocus()
})

test('reports upload progress and errors, exposes separate camera and multi-select file inputs, and defaults to the current day', async () => {
  const uploader = vi.fn<NonNullable<Parameters<typeof PhotoGallery>[0]['onUpload']>>()
    .mockImplementationOnce(async (_files, _day, report) => {
      report({ done: 1, total: 2, phase: 'uploading' })
      throw new Error('partial:1:2:quota')
    })
    .mockResolvedValue(undefined)
  setup({ onUpload: uploader })
  const { dialog } = open()
  const libraryInput = within(dialog).getByLabelText('Photo library file input')
  const camera = within(dialog).getByLabelText('Camera file input')
  expect(libraryInput).toHaveAttribute('multiple')
  expect(camera).toHaveAttribute('capture', 'environment')
  expect(camera).not.toHaveAttribute('multiple')
  expect(within(dialog).getByLabelText('Upload to day')).toHaveValue(dayDate)
  const files = [new File(['1'], 'a.jpg', { type: 'image/jpeg' }), new File(['2'], 'b.png', { type: 'image/png' })]
  fireEvent.change(libraryInput, { target: { files } })
  expect(uploader).not.toHaveBeenCalled()
  fireEvent.change(within(dialog).getByRole('textbox', { name: 'Caption for a.jpg (optional)' }), { target: { value: '  Dream photo  ' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Upload photos' }))
  expect(uploader).toHaveBeenCalledWith([{ file: files[0], caption: 'Dream photo' }, { file: files[1], caption: null }], dayDate, expect.any(Function))
  await waitFor(() => expect(within(dialog).getByRole('alert')).toHaveTextContent(/1 of 2.*capacity/i))
  expect(within(dialog).queryByRole('textbox', { name: 'Caption for a.jpg (optional)' })).not.toBeInTheDocument()
  expect(within(dialog).getByRole('textbox', { name: 'Caption for b.png (optional)' })).toBeVisible()
  fireEvent.change(within(dialog).getByLabelText('Upload to day'), { target: { value: '2026-12-17' } })
  fireEvent.change(camera, { target: { files: [files[0]] } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Upload photos' }))
  await waitFor(() => expect(uploader).toHaveBeenLastCalledWith([{ file: files[0], caption: null }], '2026-12-17', expect.any(Function)))
})

test('validates uploader permissions, confirms deletion, and downloads with a safe name', async () => {
  const remove = vi.fn().mockResolvedValue(undefined)
  const download = vi.fn().mockResolvedValue(undefined)
  setup({ onDelete: remove, onDownload: download })
  const { dialog } = open()
  const deleteButton = within(dialog).getByRole('button', { name: 'Delete photo 2' })
  expect(within(dialog).queryByRole('button', { name: 'Delete photo 1' })).not.toBeInTheDocument()
  fireEvent.click(deleteButton)
  expect(remove).not.toHaveBeenCalled()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm delete' }))
  await waitFor(() => expect(remove).toHaveBeenCalledWith(expect.objectContaining({ id: '2' })))
  fireEvent.click(within(dialog).getByRole('button', { name: 'Download photo 1' }))
  await waitFor(() => expect(download).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }), '旅伴-day1-1.webp'))
})

test('shows accessible captionless empty frames and still lets users open the empty gallery', () => {
  setup({ photos: [] }, true)
  const button = screen.getByRole('button', { name: '打开当天相册 1' })
  fireEvent.click(button)
  const dialog = screen.getByRole('dialog', { name: '旅行相册' })
  expect(within(dialog).getByText('当天还没有照片。')).toBeVisible()
})

test('the photo-only wall shows three frames and cycles all visible photos for this day before wrapping', () => {
  vi.useFakeTimers()
  const photos = [photo(1), photo(2), photo(3), photo(4), photo(5), photo(6, '2026-12-16')]
  setup({ photos })
  const wallButtons = screen.getAllByRole('button', { name: /^Open day gallery [123]$/ })
  const ids = () => wallButtons.map(button => button.getAttribute('data-photo-frame'))
  const first = ids()
  const visited = new Set(first)
  expect(wallButtons).toHaveLength(3)
  for (const button of wallButtons) {
    expect(button.textContent).toBe('')
    expect(button.querySelector('img')).toBeInTheDocument()
  }
  for (let turn = 0; turn < 5; turn += 1) {
    act(() => vi.advanceTimersByTime(6_000))
    const shown = ids()
    expect(new Set(shown).size).toBe(3)
    if (turn === 0) expect(shown).not.toEqual(first)
    shown.forEach(id => visited.add(id))
  }
  expect(visited).toEqual(new Set(['1', '2', '3', '4', '5']))
  expect(ids()).toEqual(first)
})

test('frames do not rotate during reduced motion, in a hidden tab, or while the gallery is open', () => {
  vi.useFakeTimers()
  const media = new EventTarget() as MediaQueryList
  let reduced = true
  Object.defineProperty(media, 'matches', { get: () => reduced })
  vi.stubGlobal('matchMedia', vi.fn(() => media))
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  setup()
  const wallButtons = screen.getAllByRole('button', { name: /^Open day gallery [123]$/ })
  const ids = () => wallButtons.map(button => button.getAttribute('data-photo-frame'))
  const first = ids()
  act(() => vi.advanceTimersByTime(6_000))
  expect(ids()).toEqual(first)
  reduced = false
  act(() => media.dispatchEvent(new Event('change')))
  visibility.mockReturnValue('hidden')
  act(() => document.dispatchEvent(new Event('visibilitychange')))
  act(() => vi.advanceTimersByTime(6_000))
  expect(ids()).toEqual(first)
  visibility.mockReturnValue('visible')
  act(() => document.dispatchEvent(new Event('visibilitychange')))
  const { dialog } = open()
  act(() => vi.advanceTimersByTime(6_000))
  expect(ids()).toEqual(first)
  fireEvent.keyDown(dialog, { key: 'Escape' })
  act(() => vi.advanceTimersByTime(6_000))
  expect(ids()).not.toEqual(first)
})

test('the uploaded caption sits inside its frame, follows rotation and is shown in the large photo view', () => {
  vi.useFakeTimers()
  const entries = [photo(1), photo(2), photo(3), photo(4), photo(5)]
  const photoRows = entries.map(item => item.id === '2' ? { ...item, caption: 'Dream photo' } : item)
  setup({ photos: photoRows })
  const frames = screen.getAllByRole('button', { name: /^Open day gallery [123]$/ })
  for (let step = 0; step < 5; step += 1) {
    for (const frame of frames) {
      expect(frame.textContent).toBe(frame.getAttribute('data-photo-frame') === '2' ? 'Dream photo' : '')
    }
    act(() => vi.advanceTimersByTime(6_000))
  }
  const { dialog } = open()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Open photo 2' }))
  expect(within(dialog).getByText('Dream photo')).toBeVisible()
})

test('a private demo adapter enables the real caption composer with a local-only notice', async () => {
  const onUpload = vi.fn().mockResolvedValue(undefined)
  setup({ photos: [], demo: true, onUpload })
  const { dialog } = open()
  expect(within(dialog).getByText(/stay in this page/)).toBeVisible()
  expect(within(dialog).getByRole('button', { name: 'Choose photo files' })).toBeEnabled()
  const file = new File(['photo'], 'preview.png', { type: 'image/png' })
  fireEvent.change(within(dialog).getByLabelText('Photo library file input'), { target: { files: [file] } })
  fireEvent.change(within(dialog).getByRole('textbox', { name: 'Caption for preview.png (optional)' }), { target: { value: 'Testing photos' } })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Upload photos' }))
  await waitFor(() => expect(onUpload).toHaveBeenCalledWith([{ file, caption: 'Testing photos' }], dayDate, expect.any(Function)))
})

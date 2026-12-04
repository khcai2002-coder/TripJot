/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { LanguageProvider } from '../../i18n/Language'
import { MemoryVideoAction } from './MemoryVideoAction'

const encode = vi.hoisted(() => vi.fn())
vi.mock('./makeMemoryVideo', () => ({ makeMemoryVideo: encode }))
const trip = { title: '葡萄牙 2026', start: '2026-11-15', end: '2026-11-20', demo: true, items: [] }
beforeEach(() => {
  encode.mockReset()
  vi.stubGlobal('URL', Object.assign(class TestURL extends URL {}, {
    createObjectURL: vi.fn(() => 'blob:https://example.test/memory'),
    revokeObjectURL: vi.fn(),
  }))
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear() })

test('photo selection playback order reaches the local encoder and offers a real download link', async () => {
  encode.mockResolvedValue(new Blob(['mp4 fixture'], {type:'video/mp4'}))
  render(<LanguageProvider><MemoryVideoAction {...trip} /></LanguageProvider>)
  const trigger = screen.getByRole('button', {name:'制作回忆视频'})
  fireEvent.click(trigger)
  const dialog = within(await screen.findByRole('dialog'))
  const photos = await dialog.findAllByRole('button', {name: /^照片 /})
  fireEvent.click(photos[0]); fireEvent.click(photos[1])
  const order = within(dialog.getByRole('region', {name:'播放顺序'}))
  fireEvent.click(order.getAllByRole('button', {name: /^上移照片/})[1])
  fireEvent.click(dialog.getByRole('button', {name:'生成视频'}))
  const file = await dialog.findByRole('link', {name:'下载 MP4'})
  expect(file).toHaveAttribute('download','葡萄牙 2026.mp4')
  expect(encode.mock.calls[0][0].map((p: {caption?: string}) => p.caption)).toEqual(['住宿照片', '梦想照片'])
  fireEvent.click(dialog.getByRole('button', {name:'关闭'}))
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:https://example.test/memory')
  expect(trigger).toHaveFocus()
})

test('unsupported browsers receive an explanation, not a mislabeled download', async () => {
  encode.mockRejectedValue(new Error('unsupported'))
  render(<LanguageProvider><MemoryVideoAction {...trip} /></LanguageProvider>)
  fireEvent.click(screen.getByRole('button', {name:'制作回忆视频'}))
  const dialog = within(await screen.findByRole('dialog'))
  fireEvent.click((await dialog.findAllByRole('button', {name: /^照片 /}))[0])
  fireEvent.click(dialog.getByRole('button', {name:'生成视频'}))
  expect(await dialog.findByRole('alert')).toHaveTextContent('此浏览器不能导出 MP4')
  expect(dialog.queryByRole('link', {name:'下载 MP4'})).not.toBeInTheDocument()
})

test('defaults to 1080p and retries at 1080p only after the user switches from explicitly unsupported 4K', async () => {
  encode.mockRejectedValueOnce(new Error('unsupported')).mockResolvedValueOnce(new Blob(['mp4'], {type:'video/mp4'}))
  render(<LanguageProvider><MemoryVideoAction {...trip} /></LanguageProvider>)
  fireEvent.click(screen.getByRole('button', {name:'制作回忆视频'}))
  const editor = within(await screen.findByRole('dialog'))
  fireEvent.click((await editor.findAllByRole('button', {name:/^照片 /}))[0])
  const preset = editor.getByRole('combobox', {name:'导出画质'})
  expect(preset).toHaveValue('1080p')
  const direction = editor.getByRole('combobox', {name:'视频方向'})
  expect(direction).toHaveValue('portrait')
  fireEvent.change(direction, {target:{value:'landscape'}})
  fireEvent.change(preset, {target:{value:'4k'}})
  fireEvent.click(editor.getByRole('button', {name:'生成视频'}))
  expect(await editor.findByRole('alert')).toHaveTextContent('请切回 1080p')
  expect(encode.mock.calls.map(call => call.at(-2))).toEqual(['4k'])
  expect(editor.queryByRole('link', {name:'下载 MP4'})).not.toBeInTheDocument()
  fireEvent.change(preset, {target:{value:'1080p'}})
  fireEvent.click(editor.getByRole('button', {name:'生成视频'}))
  expect(await editor.findByRole('link', {name:'下载 MP4'})).toBeVisible()
  expect(encode.mock.calls.map(call => call.slice(-2))).toEqual([['4k','landscape'],['1080p','landscape']])
})

import { expect, test, vi } from 'vitest'
import { uploadDayPhotos } from './photoUpload'
import type { OriginalPhoto } from "./originalPhoto"

const photoGroup = { groupId: 'g', memberId: 'm' }
const file = new File(['original high resolution'], 'original.png', { type: 'image/jpeg' })
const draft = { file, caption: null }
const original: OriginalPhoto = { blob: file, width: 3840, height: 2160, extension: 'jpg' as const }

function fixture() {
  return { inspect: vi.fn(async () => original), put: vi.fn(async (_path: string, _blob: Blob, _mime: string) => {}), record: vi.fn(async (_row: import('./photoTypes').NewPhoto) => {}),
    remove: vi.fn(async (_path: string) => {}), online: () => true, makeId: vi.fn(() => 'new-id') }
}

test('stores the same original file and registers 4K dimensions for the selected date', async () => {
  const inputs = fixture()
  const progress = vi.fn()
  await uploadDayPhotos(inputs, photoGroup, [{file, caption: '  Dream photo  '}], '2026-12-17', progress)
  expect(inputs.inspect).toHaveBeenCalledWith(file)
  expect(inputs.put).toHaveBeenCalledWith('g/m/new-id.jpg', file, 'image/jpeg')
  expect(inputs.put.mock.calls[0][1]).toBe(file)
  expect(inputs.record).toHaveBeenCalledWith({
    id: 'new-id', storage_path: 'g/m/new-id.jpg', group_id: 'g', uploader_member_id: 'm',
    day_date: '2026-12-17', width: 3840, height: 2160, caption: 'Dream photo',
  })
  expect(progress.mock.calls.map(([stage]) => stage)).toEqual([
    { done: 0, total: 1, phase: 'checking' }, { done: 0, total: 1, phase: 'uploading' },
    { done: 1, total: 1, phase: 'uploading' },
  ])
})

test('removes the uploaded blob if its metadata write fails; previous files remain saved', async () => {
  const inputs = fixture()
  inputs.makeId.mockReturnValueOnce('kept').mockReturnValueOnce('cleanup')
  inputs.record.mockResolvedValueOnce(undefined).mockRejectedValueOnce({ statusCode: '507' })
  await expect(uploadDayPhotos(inputs, photoGroup, [draft, draft], '2026-12-17', vi.fn())).rejects.toThrow('partial:1:2:quota')
  expect(inputs.remove.mock.calls).toEqual([['g/m/cleanup.jpg']])
})

test('offline or invalid images never write to storage', async () => {
  const offline = { ...fixture(), online: () => false }
  await expect(uploadDayPhotos(offline, photoGroup, [draft], '2026-12-17', vi.fn())).rejects.toThrow('offline')
  expect(offline.inspect).not.toHaveBeenCalled()
  const invalid = fixture()
  invalid.inspect.mockRejectedValue(new Error('invalid_type'))
  await expect(uploadDayPhotos(invalid, photoGroup, [draft], '2026-12-17', vi.fn())).rejects.toThrow('invalid_type')
  expect(invalid.put).not.toHaveBeenCalled()
})

test('never enters storage when validation returns transformed or out-of-policy bytes', async () => {
  const inputs = fixture()
  inputs.inspect.mockResolvedValue({ ...original, blob: new Blob(['transformed'], { type: 'image/jpeg' }) })
  await expect(uploadDayPhotos(inputs, photoGroup, [draft], '2026-12-17', vi.fn())).rejects.toThrow('invalid_type')
  expect(inputs.put).not.toHaveBeenCalled()
})

test('rejects an overlong caption before touching storage and omits a blank caption', async () => {
  const inputs = fixture()
  await expect(uploadDayPhotos(inputs, photoGroup, [{ file, caption: 'a'.repeat(81) }], '2026-12-17', vi.fn())).rejects.toThrow('caption_too_long')
  expect(inputs.put).not.toHaveBeenCalled()
  await uploadDayPhotos(inputs, photoGroup, [{ file, caption: '  ' }], '2026-12-17', vi.fn())
  expect(inputs.record.mock.calls[0][0]).not.toHaveProperty('caption')
})

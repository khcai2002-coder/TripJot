import { expect, test, vi } from 'vitest'
import { uploadDayPhotos } from './photoUpload'

const photoGroup = { groupId: 'g', memberId: 'm' }
const file = new File(['original high resolution'], 'original.png', { type: 'image/png' })
const resized = new Blob(['compressed'], { type: 'image/jpeg' })
const compressed = { blob: resized, width: 1600, height: 1000, extension: 'jpg' as const }

function fixture() {
  return { compress: vi.fn(async () => compressed), put: vi.fn(async (_path: string, _blob: Blob, _mime: string) => {}), record: vi.fn(async (_row: import('./photoTypes').NewPhoto) => {}),
    remove: vi.fn(async (_path: string) => {}), online: () => true, makeId: vi.fn(() => 'new-id') }
}

test('stores only the resized blob and registers compressed dimensions for the selected date', async () => {
  const inputs = fixture()
  const progress = vi.fn()
  await uploadDayPhotos(inputs, photoGroup, [file], '2026-12-17', progress)
  expect(inputs.compress).toHaveBeenCalledWith(file)
  expect(inputs.put).toHaveBeenCalledWith('g/m/new-id.jpg', resized, 'image/jpeg')
  expect(inputs.put.mock.calls[0][1]).not.toBe(file)
  expect(inputs.record).toHaveBeenCalledWith({
    id: 'new-id', storage_path: 'g/m/new-id.jpg', group_id: 'g', uploader_member_id: 'm',
    day_date: '2026-12-17', width: 1600, height: 1000,
  })
  expect(progress.mock.calls.map(([stage]) => stage)).toEqual([
    { done: 0, total: 1, phase: 'compressing' }, { done: 0, total: 1, phase: 'uploading' },
    { done: 1, total: 1, phase: 'uploading' },
  ])
})

test('removes the uploaded blob if its metadata write fails; previous files remain saved', async () => {
  const inputs = fixture()
  inputs.makeId.mockReturnValueOnce('kept').mockReturnValueOnce('cleanup')
  inputs.record.mockResolvedValueOnce(undefined).mockRejectedValueOnce({ statusCode: '507' })
  await expect(uploadDayPhotos(inputs, photoGroup, [file, file], '2026-12-17', vi.fn())).rejects.toThrow('partial:1:2:quota')
  expect(inputs.remove.mock.calls).toEqual([['g/m/cleanup.jpg']])
})

test('offline or invalid compression never uploads an original', async () => {
  const offline = { ...fixture(), online: () => false }
  await expect(uploadDayPhotos(offline, photoGroup, [file], '2026-12-17', vi.fn())).rejects.toThrow('offline')
  expect(offline.compress).not.toHaveBeenCalled()
  const invalid = fixture()
  invalid.compress.mockRejectedValue(new Error('invalid_type'))
  await expect(uploadDayPhotos(invalid, photoGroup, [file], '2026-12-17', vi.fn())).rejects.toThrow('invalid_type')
  expect(invalid.put).not.toHaveBeenCalled()
})

test('never enters storage when a compressor returns uncompressed or out-of-policy output', async () => {
  const inputs = fixture()
  inputs.compress.mockResolvedValue({ ...compressed, blob: file })
  await expect(uploadDayPhotos(inputs, photoGroup, [file], '2026-12-17', vi.fn())).rejects.toThrow('invalid_type')
  expect(inputs.put).not.toHaveBeenCalled()
})

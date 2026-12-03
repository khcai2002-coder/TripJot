import { afterEach, expect, test, vi } from 'vitest'
import { inspectOriginalPhoto, MAX_ORIGINAL_PHOTO_BYTES } from './originalPhoto'

afterEach(() => vi.unstubAllGlobals())
const sample = (bytes: number[], type: string) => new File([Uint8Array.from(bytes)], 'photo', { type })

test('passes the original 4K PNG bytes through without resizing or encoding', async () => {
  const close = vi.fn()
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 3840, height: 2160, close }))
  const original = sample([137,80,78,71,13,10,26,10,0,0,0,13], 'image/png')
  const result = await inspectOriginalPhoto(original)
  expect(result).toEqual({blob: original, width: 3840, height: 2160, extension: 'png'})
  expect(close).toHaveBeenCalled()
})

test('preserves GIF bytes and normalizes only an empty MIME label', async () => {
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 4, height: 4, close: () => {} }))
  const original = sample([71,73,70,56,57,97,4,0,4,0,0,0], '')
  const result = await inspectOriginalPhoto(original)
  expect(result.extension).toBe('gif')
  expect(result.blob.type).toBe('image/gif')
  expect(await result.blob.arrayBuffer()).toEqual(await original.arrayBuffer())
})

test('rejects SVG, misleading type, oversized and invalid images', async () => {
  const decode = vi.fn().mockResolvedValue({ width: 10000, height: 10000, close: () => {} })
  vi.stubGlobal('createImageBitmap', decode)
  await expect(inspectOriginalPhoto(new File(['<svg/>'], 'fake.jpg', { type: 'image/jpeg' }))).rejects.toThrow('invalid_type')
  const bytes = [137,80,78,71,13,10,26,10,0,0,0,13]
  await expect(inspectOriginalPhoto(sample(bytes,'image/svg+xml'))).rejects.toThrow('invalid_type')
  await expect(inspectOriginalPhoto(new File([new Uint8Array(MAX_ORIGINAL_PHOTO_BYTES+1)],'big.png'))).rejects.toThrow('too_large')
  expect(decode).not.toHaveBeenCalled()
  await expect(inspectOriginalPhoto(sample(bytes, 'image/png'))).rejects.toThrow('too_large')
})

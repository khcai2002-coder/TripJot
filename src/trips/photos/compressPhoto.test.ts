// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { compressPhoto } from './compressPhoto'

const LIMIT = 200 * 1024
const decode = vi.fn()
const setTransform = vi.fn()
const drawImage = vi.fn()
const closed = vi.fn()

function jpeg(width: number, height: number, orientation = 1) {
  return Uint8Array.from([
    255, 216, 255, 225, 0, 34, 69, 120, 105, 102, 0, 0,
    73, 73, 42, 0, 8, 0, 0, 0, 1, 0, 18, 1, 3, 0, 1, 0, 0, 0, orientation, 0, 0, 0, 0, 0, 0, 0,
    255, 192, 0, 8, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 255, 217,
  ])
}

function file(bytes: Uint8Array<ArrayBuffer>, mime = 'image/jpeg') {
  const value = new File([bytes], 'input', { type: mime })
  return Object.assign(value, { arrayBuffer: vi.fn(async () => bytes.buffer) })
}

beforeEach(() => {
  vi.stubGlobal('createImageBitmap', decode)
  decode.mockResolvedValue({ width: 2400, height: 1200, close: closed })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    setTransform, fillRect: vi.fn(), drawImage,
  } as unknown as CanvasRenderingContext2D)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

test('rejects unsupported MIME, unverifiable bytes, raw size and image dimensions before decoding', async () => {
  const suspicious = file(jpeg(10, 10), 'image/svg+xml')
  const invalid = file(new Uint8Array([1, 2, 3]))
  const huge = file(jpeg(9000, 9000))
  const tooMuchRaw = Object.assign(file(jpeg(100, 100)), { arrayBuffer: vi.fn() })
  Object.defineProperty(tooMuchRaw, 'size', { value: 20 * 1024 * 1024 + 1 })
  await expect(compressPhoto(suspicious)).rejects.toThrow('invalid_type')
  await expect(compressPhoto(invalid)).rejects.toThrow('invalid_type')
  await expect(compressPhoto(huge)).rejects.toThrow('too_large')
  await expect(compressPhoto(tooMuchRaw)).rejects.toThrow('too_large')
  expect(suspicious.arrayBuffer).not.toHaveBeenCalled()
  expect(tooMuchRaw.arrayBuffer).not.toHaveBeenCalled()
  expect(decode).not.toHaveBeenCalled()
})

test('neutralizes EXIF before decoding and rotates with a Canvas transform', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback =>
    callback(new Blob(['new image'], { type: 'image/jpeg' })))
  const raw = file(jpeg(2400, 1200, 6))
  const output = await compressPhoto(raw)
  expect(output).toMatchObject({ width: 800, height: 1600, extension: 'jpg' })
  expect(output.blob).not.toBe(raw)
  expect(decode.mock.calls[0]?.[0].size).toBeLessThan(raw.size)
  expect(setTransform).toHaveBeenCalledWith(0, 1, -1, 0, 800, 0)
  expect(closed).toHaveBeenCalledOnce()
})

test('steps down resolution when no quality can meet the byte cap and never returns an oversized blob', async () => {
  const attempts: Array<{width: number; height: number; quality: number | undefined}> = []
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done, _type, quality) {
    attempts.push({ width: this.width, height: this.height, quality })
    const length = this.width >= 1600 ? LIMIT + 1 : LIMIT - 100
    done(new Blob([new Uint8Array(length)], { type: 'image/jpeg' }))
  })
  const result = await compressPhoto(file(jpeg(2400, 1200)))
  expect(attempts[0].width).toBe(1600)
  expect(attempts.filter(attempt => attempt.width === 1600).at(-1)?.quality).toBeLessThan(attempts[0].quality!)
  expect(result.blob.size).toBeLessThanOrEqual(LIMIT)
  expect(result.width).toBeLessThan(1600)
  expect(result.height).toBeLessThan(800)
  expect(drawImage).toHaveBeenCalled()
  expect(closed).toHaveBeenCalledOnce()
})

test('rejects when the encoder cannot produce a compatible photo and closes the decoder', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(null))
  await expect(compressPhoto(file(jpeg(2400, 1200)))).rejects.toThrow('invalid_type')
  expect(closed).toHaveBeenCalledOnce()
})

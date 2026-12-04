import { expect, test } from 'vitest'
import { collectMemoryPhotos, limitPhotos, movePhoto, safeVideoName, slideLength, togglePhoto, videoSize } from './memoryModel'

test('combines wall and approved arrangement photos, drops missing URLs and duplicate sample images, sorts by day', () => {
  expect(collectMemoryPhotos([
    { id: 'p1', day_date: '2026-12-03', url: '/a.webp', caption: 'Coast' },
    { id: 'p2', day_date: '2026-12-01', url: null },
  ], [{ id: 'i1', day_date: '2026-12-01', title: 'Lisbon' }, { id: 'i2', day_date: '2026-12-03', title: 'Coast' }], {
    i1: [{ id: 'a1', url: '/b.webp' }],
    i2: [{ id: 'a2', url: '/a.webp' }],
    hidden: [{ id: 'hidden', url: '/not-approved.webp' }],
  }).map(({ date, caption }) => [date, caption])).toEqual([
    ['2026-12-01', 'Lisbon'], ['2026-12-03', 'Coast'],
  ])
})
test('selection toggles with a cap and moves a single photo without losing any others', () => {
  const full = Array.from({ length: limitPhotos }, (_, i) => String(i))
  expect(togglePhoto(full, 'extra')).toEqual(full)
  expect(togglePhoto(['a', 'b'], 'a')).toEqual(['b'])
  expect(togglePhoto(['a'], 'b')).toEqual(['a', 'b'])
  expect(movePhoto(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c'])
  expect(movePhoto(['a', 'b'], 0, -1)).toEqual(['a', 'b'])
})
test('a nonempty selection runs 15 to 30 seconds and filenames are safe', () => {
  for (let n = 1; n <= limitPhotos; n++) {
    expect(slideLength(n) * n).toBeGreaterThanOrEqual(15)
    expect(slideLength(n) * n).toBeLessThanOrEqual(30)
  }
  expect(safeVideoName('葡萄牙：回忆/2026')).toBe('葡萄牙：回忆-2026.mp4')
})

test('quality and orientation independently select native export dimensions', () => {
  expect(videoSize('1080p', 'portrait')).toMatchObject({ width:1080, height:1920 })
  expect(videoSize('1080p', 'landscape')).toMatchObject({ width:1920, height:1080 })
  expect(videoSize('4k', 'portrait')).toMatchObject({ width:2160, height:3840 })
  expect(videoSize('4k', 'landscape')).toMatchObject({ width:3840, height:2160 })
})

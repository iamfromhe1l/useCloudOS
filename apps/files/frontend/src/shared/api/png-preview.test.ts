import { afterEach, expect, it, vi } from 'vitest'

import { canPreviewPNG, PNG_PREVIEW_LIMIT, readPNGPreview } from './png-preview'
import { validateStaticPNG } from './png-structure'

const sample = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAMAAAAB4CAIAAAArJ2pIAAABmElEQVR42u3dQQ3CQBRF0W8FE5XCGg9IwgUmWOMACewgQUADpE3735zkKng5i1l0OjUdTtLflQkEkAASQAJIAkgACSABJAEkgASQAJIAEkACSABJAAkgASSABJAEkADautv1+X3mAuhnNDABtDCdkRkVOmsEEDoYAbSpnkEMFT0MAbRTOiMwKnoYAqiBnlRDRQ9DAAEE0Bh68gwVPQwB1ExPkiGAAAKooZ4YQwABBFBPPRmGAAIIoLZ6AgwBBBBAAAEEEED0jGgIIIAAAggggAACCCCAAAIIIIAAAggggAACCCCAAAIIIIAAAggggAACyPdAAAEEEEAAAQQQQO6FAQQQQAy5Gw8QQAC1MpQxNUAAAdTQUMzOsYAmf2kFKNJQ2MIAAQRQH0N58+YDmrzWA1CAodRhRwG0IaPsSZcHdD5etOcAEkACCCCAAAIIIAEkgAACCCCAABJAAmi2x/2l9QJIAAEEkDOQMxBAAkgACSCAAAJIACkfkIYKIAEkgASQAJIAEkACSABJAAkgASSAJIAEkAASQNKnN5zQdvNWc72PAAAAAElFTkSuQmCC',
  ),
  (char) => char.charCodeAt(0),
)

afterEach(() => vi.unstubAllGlobals())

it('only enables preview for listed small regular PNG files', () => {
  const valid = { name: 'image.PNG', kind: 'file', size: PNG_PREVIEW_LIMIT }
  expect(canPreviewPNG(valid)).toBe(true)
  expect(canPreviewPNG({ ...valid, kind: 'directory' })).toBe(false)
  expect(canPreviewPNG({ ...valid, kind: 'symlink' })).toBe(false)
  expect(canPreviewPNG({ ...valid, name: 'image.svg' })).toBe(false)
  expect(canPreviewPNG({ ...valid, size: PNG_PREVIEW_LIMIT + 1 })).toBe(false)
})

it('validates static PNG dimensions and complete chunks before handing bytes to the browser', () => {
  expect(() => validateStaticPNG(sample)).not.toThrow()
  const wrongMagic = sample.slice()
  wrongMagic[0] = 0
  expect(() => validateStaticPNG(wrongMagic)).toThrow('Invalid PNG')
  const tooWide = sample.slice()
  new DataView(tooWide.buffer).setUint32(16, 4097)
  expect(() => validateStaticPNG(tooWide)).toThrow('Invalid PNG')
  const tooManyPixels = sample.slice()
  new DataView(tooManyPixels.buffer).setUint32(16, 4096)
  new DataView(tooManyPixels.buffer).setUint32(20, 4096)
  expect(() => validateStaticPNG(tooManyPixels)).toThrow('Invalid PNG')
  expect(() => validateStaticPNG(sample.subarray(0, -1))).toThrow('Invalid PNG')
  const animated = new Uint8Array(sample.length + 20)
  animated.set(sample.subarray(0, 33))
  new DataView(animated.buffer).setUint32(33, 8)
  animated.set(new TextEncoder().encode('acTL'), 37)
  animated.set(sample.subarray(33), 53)
  expect(() => validateStaticPNG(animated)).toThrow('Invalid PNG')
})

it('uses the existing same-origin gateway and fixes the image MIME type', async () => {
  const abort = new AbortController().signal
  const get = vi.fn(
    async () => new Response(sample, { headers: { 'Content-Type': 'application/octet-stream' } }),
  )
  vi.stubGlobal('fetch', get)
  const image = await readPNGPreview('test & art.png', abort)
  expect(image.type).toBe('image/png')
  expect(image.size).toBe(sample.length)
  expect(get).toHaveBeenCalledExactlyOnceWith('/api/apps/files/content?path=test+%26+art.png', {
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'error',
    signal: abort,
  })
})

it('cancels reading when actual bytes exceed the limit even without a length header', async () => {
  const cancel = vi.fn()
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(PNG_PREVIEW_LIMIT + 1))
    },
    cancel,
  })
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(body)),
  )
  await expect(readPNGPreview('growing.png', new AbortController().signal)).rejects.toThrow(
    'too large',
  )
  expect(cancel).toHaveBeenCalledOnce()
})

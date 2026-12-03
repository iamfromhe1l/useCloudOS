import { expect, it } from 'vitest'

import { validateJPEG } from './jpeg-structure'

const start = [0xff, 0xd8]
const frame = [0xff, 0xc0, 0, 11, 8, 0, 120, 0, 192, 1, 1, 0x11, 0]
const scan = [0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 0xab, 0xff, 0, 0xbb]
const end = [0xff, 0xd9]
const jpeg = (...segments: number[][]) => new Uint8Array(segments.flat())

it('accepts a bounded baseline or progressive frame and correctly skips stuffed scan bytes', () => {
  expect(() => validateJPEG(jpeg(start, frame, scan, end))).not.toThrow()
  const progressive = frame.slice()
  progressive[1] = 0xc2
  expect(() => validateJPEG(jpeg(start, progressive, scan, scan, end))).not.toThrow()
})

it('rejects invalid headers, unsupported frames, oversize dimensions and trailing data', () => {
  const full = jpeg(start, frame, scan, end)
  expect(() => validateJPEG(full.subarray(0, -1))).toThrow('Invalid JPEG')
  expect(() => validateJPEG(jpeg(start, frame, scan, end, [0]))).toThrow('Invalid JPEG')
  expect(() => validateJPEG(jpeg(start, frame, scan, frame, scan, end))).toThrow('Invalid JPEG')
  expect(() => validateJPEG(jpeg(start, scan, end))).toThrow('Invalid JPEG')
  const tooWide = frame.slice()
  tooWide[7] = 16
  tooWide[8] = 1
  expect(() => validateJPEG(jpeg(start, tooWide, scan, end))).toThrow('Invalid JPEG')
  const unsupported = frame.slice()
  unsupported[1] = 0xc3
  expect(() => validateJPEG(jpeg(start, unsupported, scan, end))).toThrow('Invalid JPEG')
})

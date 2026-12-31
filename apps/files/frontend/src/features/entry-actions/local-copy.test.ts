import { afterEach, expect, it, vi } from 'vitest'

import { maximum } from './integrity'
import { compareCopy, validCopySize } from './local-copy'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const file = new File(['abc'], 'only-here')
const digest = '01'.repeat(32)
function compare(signal = new AbortController().signal) {
  return compareCopy(file, file.size, digest, signal)
}

it('includes empty and 128 MiB, rejecting invalid sizes before reading', async () => {
  expect([0, maximum, maximum + 1, -1, 0.5, NaN, Infinity].map(validCopySize)).toEqual([
    true,
    true,
    false,
    false,
    false,
    false,
    false,
  ])
  const read = vi.spyOn(FileReader.prototype, 'readAsArrayBuffer')
  const hash = vi.fn()
  vi.stubGlobal('crypto', { subtle: { digest: hash } })
  expect(await compareCopy(file, 4, digest, new AbortController().signal)).toBe('different')
  expect(
    await compareCopy({ size: maximum + 1 } as File, 3, digest, new AbortController().signal),
  ).toBe('large')
  expect(read).not.toHaveBeenCalled()
  expect(hash).not.toHaveBeenCalled()
})

it('does not read on an insecure origin or when cancelled before starting', async () => {
  const read = vi.spyOn(FileReader.prototype, 'readAsArrayBuffer')
  vi.stubGlobal('crypto', {})
  expect(await compare()).toBe('unsupported')
  vi.stubGlobal('crypto', { subtle: { digest: vi.fn() } })
  expect(await compare(AbortSignal.abort())).toBe('cancelled')
  expect(read).not.toHaveBeenCalled()
})

it('aborts an in-progress file read before digest', async () => {
  const hash = vi.fn()
  vi.stubGlobal('crypto', { subtle: { digest: hash } })
  const controller = new AbortController()
  const result = compare(controller.signal)
  controller.abort()
  expect(await result).toBe('cancelled')
  expect(hash).not.toHaveBeenCalled()
})

it('holds the single slot until a cancelled Web Crypto operation actually settles', async () => {
  let release!: (value: ArrayBuffer) => void
  const hash = vi.fn(
    () =>
      new Promise<ArrayBuffer>((resolve) => {
        release = resolve
      }),
  )
  vi.stubGlobal('crypto', { subtle: { digest: hash } })
  const controller = new AbortController()
  const result = compare(controller.signal)
  await vi.waitFor(() => expect(hash).toHaveBeenCalledWith('SHA-256', expect.any(ArrayBuffer)))
  controller.abort()
  expect(await compare()).toBe('busy')
  release(new Uint8Array(32).fill(1).buffer)
  expect(await result).toBe('cancelled')
  expect(hash).toHaveBeenCalledTimes(1)
})

it('rejects malformed outputs, read errors and digest failures', async () => {
  const hash = vi
    .fn()
    .mockResolvedValueOnce(new ArrayBuffer(31))
    .mockResolvedValueOnce('invalid')
    .mockRejectedValueOnce(new Error())
  vi.stubGlobal('crypto', { subtle: { digest: hash } })
  for (let i = 0; i < 3; i++) expect(await compare()).toBe('error')
  vi.spyOn(FileReader.prototype, 'readAsArrayBuffer').mockImplementation(() => {
    throw new Error()
  })
  expect(await compare()).toBe('error')
  expect(hash).toHaveBeenCalledTimes(3)
})

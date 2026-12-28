import { afterEach, expect, it, vi } from 'vitest'

import { createCopy, reviewCopy } from './transfer'

const selection = { plan: 'p1', snapshot: 'snap', source: 'notes', target: 'archive/notes' }
const signal = new AbortController().signal
const response = (length = '1', hash = 'a'.repeat(64)) =>
  new Response(new Uint8Array([1]), {
    headers: {
      'content-type': 'application/octet-stream',
      'content-length': length,
      'X-Usecloud-Copy-SHA256': hash,
    },
  })
afterEach(() => vi.unstubAllGlobals())

it.each([['2'], ['0'], ['8388609'], ['1', ''], ['1', 'x'.repeat(64)]])(
  'does not send incomplete or unverifiable bytes %s %s',
  async (length, hash = 'a'.repeat(64)) => {
    const fetcher = vi.fn(async () => response(length, hash))
    vi.stubGlobal('fetch', fetcher)
    const start = vi.fn()
    await expect(createCopy(selection, signal, start)).rejects.toThrow(/could not verify/)
    expect(start).not.toHaveBeenCalled()
    expect(fetcher).toHaveBeenCalledOnce()
  },
)
it('rejects a different preview target', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ ...selection, target: 'another' }))
  await expect(reviewCopy(selection, signal)).rejects.toThrow(/did not confirm/)
})
it('does not retry a lost write response', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(response())
    .mockRejectedValueOnce(new Error('offline'))
  vi.stubGlobal('fetch', fetcher)
  await expect(createCopy(selection, signal, vi.fn())).rejects.toThrow(/not confirmed/)
  expect(fetcher).toHaveBeenCalledTimes(2)
})

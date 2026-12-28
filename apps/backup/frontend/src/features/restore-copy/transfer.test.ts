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

const nested = {
  ...selection,
  source: 'Shared folder/Scan & 1.pdf',
  file: { directory: 'Shared folder', entry: 'Scan & 1.pdf', revision: 'f'.repeat(64), size: 1 },
}
it.each([response('2'), response(), new Response(null, { status: 409 }), response('1', '')])(
  'stops before Files on a rejected or inconsistent entry',
  async (reply) => {
    const fetcher = vi.fn().mockResolvedValueOnce(reply)
    vi.stubGlobal('fetch', fetcher)
    const write = vi.fn()
    await expect(createCopy(nested, signal, write)).rejects.toThrow(/Nothing was sent/)
    expect(write).not.toHaveBeenCalled()
    expect(fetcher).toHaveBeenCalledOnce()
    expect(
      Object.fromEntries(new URL(fetcher.mock.calls[0]![0], 'https://local').searchParams),
    ).toEqual({
      plan: 'p1',
      snapshot: 'snap',
      source: 'Shared folder',
      entry: 'Scan & 1.pdf',
      file: '.',
      revision: 'f'.repeat(64),
      size: '1',
      copy: 'entry',
    })
  },
)
it('does not forward a read resolved after changing the snapshot', async () => {
  const controller = new AbortController()
  const fetcher = vi.fn(async () => {
    controller.abort()
    return response()
  })
  vi.stubGlobal('fetch', fetcher)
  const write = vi.fn()
  await expect(createCopy(nested, controller.signal, write)).rejects.toThrow()
  expect(write).not.toHaveBeenCalled()
  expect(fetcher).toHaveBeenCalledOnce()
})

it('preserves single-file restore without Web Crypto', async () => {
  vi.stubGlobal('crypto', undefined)
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(response())
    .mockResolvedValueOnce(new Response(null, { status: 201 }))
  vi.stubGlobal('fetch', fetcher)
  const start = vi.fn()
  await createCopy(selection, signal, start)
  expect(start).toHaveBeenCalledOnce()
  expect(fetcher).toHaveBeenCalledTimes(2)
  expect(fetcher.mock.calls[0]![0]).toContain('copy=1')
})

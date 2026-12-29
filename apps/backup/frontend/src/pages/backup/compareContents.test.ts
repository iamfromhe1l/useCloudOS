import { afterEach, expect, it, vi } from 'vitest'

import { canCheck, compareContents, decodeObservation } from './compareContents'
const identity = {
  plan: 'default',
  snapshot: 'snap',
  revision: 'a'.repeat(64),
  source: 'docs',
  folder: 'sub',
  after: '',
}
const name = 'A & B.txt'
const observation = {
  ...identity,
  name,
  status: 'match',
  observedAt: '2026-12-10T12:45:02.123456789Z',
}
const entry = { name, directory: false, size: 0 }
const row = { status: 'same_size', currentSize: 0 } as const
afterEach(() => {
  vi.unstubAllGlobals()
})
it.each(['match', 'different', 'unknown'])('accepts exactly %s with UTC nanoseconds', (status) => {
  expect(decodeObservation({ ...observation, status }, identity, name)).toEqual({
    status,
    observedAt: observation.observedAt,
  })
})
it.each(Object.keys(observation))('rejects missing or changed %s', (key) => {
  const incomplete: Record<string, unknown> = { ...observation }
  delete incomplete[key]
  for (const value of [incomplete, { ...observation, [key]: 'wrong' }])
    expect(() => decodeObservation(value, identity, name)).toThrow()
})
it('rejects legacy, extra data and invalid timestamps', () => {
  for (const value of [
    null,
    [],
    { entries: [] },
    { ...observation, hash: 'unexpected' },
    ...[
      '2026-02-30T00:00:00Z',
      '0001-01-01T00:00:00Z',
      '2026-12-10T12:45:02.1234567890Z',
      '2026-12-10T12:45:02+00:00',
    ].map((observedAt) => ({ ...observation, observedAt })),
  ])
    expect(() => decodeObservation(value, identity, name)).toThrow()
})
it('requires a regular same-size file within the inclusive limit', () => {
  const max = 8 * 1024 * 1024
  for (const size of [0, max, max + 1, -1, 0.5])
    expect(canCheck(identity, { ...entry, size }, { ...row, currentSize: size })).toBe(
      size === 0 || size === max,
    )
  expect(canCheck(identity, { ...entry, directory: true }, row)).toBe(false)
  expect(canCheck(identity, entry, { status: 'unknown' })).toBe(false)
  expect(canCheck(identity, entry, { ...row, currentSize: 1 })).toBe(false)
})
it.each([400, 401, 403, 408, 409, 422, 503, 504, 206, 200])(
  'fails closed without retry for %i with unexpected media',
  async (status) => {
    const request = vi.fn(async () => new Response(JSON.stringify(observation), { status }))
    vi.stubGlobal('fetch', request)
    await expect(
      compareContents({ identity, entries: [entry] }, name, row, new AbortController().signal),
    ).rejects.toThrow()
    expect(request).toHaveBeenCalledTimes(1)
  },
)
it('encodes the exact path, filename and empty cursor without caching or sending a body', async () => {
  const request = vi.fn(async (_url: string, _options: RequestInit) => Response.json(observation))
  vi.stubGlobal('fetch', request)
  const signal = new AbortController().signal
  await expect(compareContents({ identity, entries: [entry] }, name, row, signal)).resolves.toEqual(
    { status: observation.status, observedAt: observation.observedAt },
  )
  expect(request).toHaveBeenCalledTimes(1)
  const [path, options] = request.mock.calls[0]!
  const url = new URL(path, 'https://test.invalid')
  expect(url.pathname).toBe('/api/apps/backup/restore')
  expect(url.searchParams.size).toBe(9)
  expect(Object.fromEntries(url.searchParams)).toEqual({
    ...identity,
    browse: '1',
    compare: '1',
    verify: name,
  })
  expect(options).toEqual({
    credentials: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    signal,
  })
})

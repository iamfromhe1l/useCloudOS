import { afterEach, expect, it, vi } from 'vitest'

import { checkBytes, decodeDigest, integrityQuery, maximum } from './integrity'

const file = {
  kind: 'file',
  path: 'Фото/A + b.jpg',
  name: 'A + b.jpg',
  modifiedAt: '2026-01-01T00:00:00.000000001Z',
  size: 0,
} as const
const sha256 = 'ab'.repeat(32)
afterEach(() => {
  vi.unstubAllGlobals()
})
it('binds exact bytes, timestamp and scope', () => {
  expect(integrityQuery(file, false)?.toString()).toBe(
    'path=%D0%A4%D0%BE%D1%82%D0%BE%2FA+%2B+b.jpg&size=0&modifiedAt=2026-01-01T00%3A00%3A00.000000001Z&hidden=0',
  )
  expect(integrityQuery({ ...file, path: '.x', size: maximum }, true)?.get('hidden')).toBe('1')
})
it.each([
  { size: -1 },
  { size: maximum + 1 },
  { size: 1.5 },
  { kind: 'directory' as const },
  { kind: 'symlink' as const },
  { path: 'a/../b' },
  { path: 'a/.x' },
  { path: '.upload-x' },
  { modifiedAt: '2026-02-29T00:00:00Z' },
  { modifiedAt: '2026-01-01T00:00:00.000Z' },
])('excludes invalid selection %j', (patch) => {
  expect(integrityQuery({ ...file, ...patch }, false)).toBeNull()
})
it('accepts a single lowercase SHA-256 only', () => {
  expect(decodeDigest({ sha256 })).toEqual({ digest: sha256 })
  for (const value of [
    null,
    [],
    {},
    { sha256, selection: 'x' },
    { sha256: 1 },
    { sha256: sha256.toUpperCase() },
    { sha256: sha256.slice(1) },
    { sha256: sha256 + 'a' },
  ])
    expect(decodeDigest(value)).toBe('unavailable')
})
it.each([
  [400, 'unavailable'],
  [401, 'denied'],
  [403, 'denied'],
  [409, 'changed'],
  [413, 'large'],
  [429, 'busy'],
  [504, 'timeout'],
  [206, 'unavailable'],
] as const)('never accepts a digest on %i', async (status, message) => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ sha256 }, { status }))
  vi.stubGlobal('fetch', fetch)
  expect(await checkBytes(integrityQuery(file, false)!, new AbortController().signal)).toBe(message)
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch.mock.calls[0]?.[1]).toMatchObject({
    cache: 'no-store',
    redirect: 'error',
    mode: 'same-origin',
  })
})
it('rejects duplicate keys and wrong media types', async () => {
  for (const response of [
    new Response('{"sha256":"' + sha256 + '","sha256":"' + sha256 + '"}', {
      headers: { 'content-type': 'application/json' },
    }),
    new Response(JSON.stringify({ sha256 })),
  ]) {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
    expect(await checkBytes(integrityQuery(file, false)!, new AbortController().signal)).toBe(
      'unavailable',
    )
  }
})

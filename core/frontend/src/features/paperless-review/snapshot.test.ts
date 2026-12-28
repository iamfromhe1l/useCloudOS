import { afterEach, expect, it, vi } from 'vitest'

import fixture from '../../../tests/paperless-response.json'
import { readSnapshot } from './snapshot'

afterEach(() => vi.unstubAllGlobals())

function read(body: unknown, status = 200) {
  vi.stubGlobal('fetch', async () => Response.json(body, { status }))
  return readSnapshot(new AbortController().signal)
}
it('reads the full admin snapshot with one plain JSON GET', async () => {
  const fetcher = vi.fn(async () => Response.json(fixture))
  vi.stubGlobal('fetch', fetcher)
  expect(await readSnapshot(new AbortController().signal)).toEqual(fixture)
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect(fetcher).toHaveBeenCalledWith('/api/v1/store/candidates/paperless', {
    mode: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    headers: { Accept: 'application/json' },
    signal: expect.anything(),
  })
})
it('rejects missing fields, invented capabilities and misleading recovery claims', async () => {
  for (const field of Object.keys(fixture))
    expect(await read({ ...fixture, [field]: undefined })).toBe('unknown')
  for (const patch of [
    { ready: true },
    { installation: 'ready' },
    { signature: 'verified' },
    { postgresIndex: 'supported' },
    { russianOCR: 'verified' },
    { backup: 'available' },
    { recoveryTrial: 'passed' },
    { package: '3.6.3' },
  ])
    expect(await read({ ...fixture, ...patch })).toBe('unknown')
  for (const key of Object.keys(fixture.proposed))
    expect(await read({ ...fixture, proposed: { ...fixture.proposed, [key]: true } })).toBe(
      'unknown',
    )
})
it('checks every component pin, including null and distinct descriptor types', async () => {
  for (const component of ['webserver', 'db', 'broker'] as const) {
    const pin = fixture.metadata[component]
    for (const key of [...Object.keys(pin), 'trusted']) {
      const changed = { ...pin, [key]: 'sha256:' + '0'.repeat(64) }
      expect(
        await read({ ...fixture, metadata: { ...fixture.metadata, [component]: changed } }),
      ).toBe('unknown')
    }
  }
})
it('withholds data on partial success, expired sessions and unavailable services', async () => {
  for (const status of [201, 206, 404, 503]) expect(await read(fixture, status)).toBe('unknown')
  for (const status of [401, 403]) expect(await read(fixture, status)).toBe('denied')
})

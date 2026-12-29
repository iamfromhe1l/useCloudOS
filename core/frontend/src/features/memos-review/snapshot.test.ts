import { afterEach, expect, it, vi } from 'vitest'

import fixture from '../../../tests/memos-response.json'
import { readSnapshot } from './snapshot'

afterEach(() => vi.unstubAllGlobals())
function read(body: unknown, status = 200) {
  vi.stubGlobal('fetch', async () => Response.json(body, { status }))
  return readSnapshot(new AbortController().signal)
}
it('accepts the complete Memos record and rejects missing fields', async () => {
  expect(await read(fixture)).toEqual(fixture)
  for (const key of Object.keys(fixture))
    expect(await read({ ...fixture, [key]: undefined })).toBe('unknown')
})
it('rejects altered pins, extra fields and changes to the proposed isolation', async () => {
  for (const key of Object.keys(fixture.metadata))
    expect(
      await read({
        ...fixture,
        metadata: { ...fixture.metadata, [key]: 'sha256:' + 'f'.repeat(64) },
      }),
    ).toBe('unknown')
  for (const key of Object.keys(fixture.proposed))
    expect(await read({ ...fixture, proposed: { ...fixture.proposed, [key]: true } })).toBe(
      'unknown',
    )
  for (const overrides of [
    { installed: true },
    { package: {} },
    { signature: 'verified' },
    { approval: 'approved' },
    { backup: 'available' },
    { metadata: { ...fixture.metadata, extra: true } },
  ])
    expect(await read({ ...fixture, ...overrides })).toBe('unknown')
})
it('requires a successful review response', async () => {
  for (const status of [201, 206, 503]) expect(await read(fixture, status)).toBe('unknown')
  for (const status of [401, 403]) expect(await read(fixture, status)).toBe('denied')
})

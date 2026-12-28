import { afterEach, expect, it, vi } from 'vitest'

import legacy from '../../../tests/syncthing-response.json'
import fixture from '../../../tests/syncthing-review-v2.json'
import { readSnapshot } from './snapshot'

afterEach(() => vi.unstubAllGlobals())
function read(body: unknown, status = 200) {
  vi.stubGlobal('fetch', async () => Response.json(body, { status }))
  return readSnapshot(new AbortController().signal)
}
it('accepts only the complete offline record', async () => {
  expect(await read(fixture)).toEqual(fixture)
  for (const key of Object.keys(fixture))
    expect(await read({ ...fixture, [key]: undefined })).toBe('unknown')
})
it('rejects altered metadata and proposals including valid-looking digests', async () => {
  for (const key of Object.keys(fixture.metadata))
    expect(
      await read({
        ...fixture,
        metadata: { ...fixture.metadata, [key]: 'sha256:' + 'a'.repeat(64) },
      }),
    ).toBe('unknown')
  for (const key of Object.keys(fixture.proposed))
    expect(await read({ ...fixture, proposed: { ...fixture.proposed, [key]: 'enabled' } })).toBe(
      'unknown',
    )
})
it('fails closed on unexpected claims, package identity, incomplete success or errors', async () => {
  for (const extra of [
    { installation: 'ready' },
    { approval: 'recorded' },
    { provenance: 'verified' },
    { package: '2.2.0' },
    { runtime: 'running' },
    { signature: true },
    { publisher: 'trusted' },
    { statement: 'verified' },
    { deletionsMayPropagate: false },
    { syncIsBackup: true },
    { peerTraffic: 'allowed' },
    { layout: 'ready' },
    { snapshotRevision: '0'.repeat(40) },
  ])
    expect(await read({ ...fixture, ...extra })).toBe('unknown')
  for (const status of [201, 206, 400, 405, 503])
    expect(await read(fixture, status)).toBe('unknown')
  for (const status of [401, 403]) expect(await read(fixture, status)).toBe('denied')
})

it('rejects legacy, mixed profiles and invented evidence', async () => {
  for (const response of [
    legacy,
    { ...fixture, statement: 'unread' },
    { ...fixture, profile: 'other' },
    { ...fixture, review: null },
    { ...fixture, controls: [] },
    null,
  ]) {
    expect(await read(response)).toBe('unknown')
  }
})
it('requires every historical review and synthetic control field exactly', async () => {
  for (const group of ['review', 'controls'] as const) {
    const fields = fixture[group]
    for (const key of Object.keys(fields)) {
      for (const replacement of [undefined, 'verified', 0, false, null]) {
        expect(await read({ ...fixture, [group]: { ...fields, [key]: replacement } })).toBe(
          'unknown',
        )
      }
    }
    expect(await read({ ...fixture, [group]: { ...fields, ready: true } })).toBe('unknown')
  }
  expect(
    await read({
      ...fixture,
      review: { ...fixture.review, extractDigest: fixture.metadata.predicateDigest },
    }),
  ).toBe('unknown')
})

it('rejects a v2-labelled legacy response and extra nested claims', async () => {
  expect(await read({ ...legacy, profile: fixture.profile })).toBe('unknown')
  expect(await read({ ...fixture, metadata: { ...fixture.metadata, verified: true } })).toBe(
    'unknown',
  )
  expect(await read({ ...fixture, review: { ...fixture.review, statementBytes: '22237' } })).toBe(
    'unknown',
  )
})

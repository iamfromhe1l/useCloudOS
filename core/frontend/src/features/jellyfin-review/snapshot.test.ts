import { afterEach, expect, it, vi } from 'vitest'

import projectBuild from '../../../tests/jellyfin-build.json'
import fixture from '../../../tests/jellyfin-response.json'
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
    { package: '12.4.0' },
    { runtime: 'running' },
    { signature: true },
    { snapshotRevision: '0'.repeat(40) },
  ])
    expect(await read({ ...fixture, ...extra })).toBe('unknown')
  for (const status of [201, 206, 400, 405, 503])
    expect(await read(fixture, status)).toBe('unknown')
  for (const status of [401, 403]) expect(await read(fixture, status)).toBe('denied')
})

it('accepts only the reviewed build bound to the exact official snapshot', async () => {
  const full = { ...fixture, projectBuild }
  expect(await read(full)).toEqual(full)
  for (const key of Object.keys(projectBuild)) {
    expect(await read({ ...full, projectBuild: { ...projectBuild, [key]: undefined } })).toBe(
      'unknown',
    )
    expect(await read({ ...full, projectBuild: { ...projectBuild, [key]: 'changed' } })).toBe(
      'unknown',
    )
  }
  for (const key of Object.keys(fixture))
    expect(await read({ ...full, [key]: undefined })).toBe('unknown')
  const server = '1'.repeat(40)
  expect(
    await read({
      ...full,
      metadata: { ...fixture.metadata, revision: server },
      projectBuild: { ...projectBuild, server },
    }),
  ).toBe('unknown')
  expect(await read({ ...full, other: true })).toBe('unknown')
})
it('rejects altered blocker order, incomplete builds and unexpected claims', async () => {
  const ids = projectBuild.blockers
  for (const blockers of [
    ids.slice(1),
    [...ids, 'extra'],
    [...ids].reverse(),
    [...ids.slice(1), ids[1]],
    { ...ids },
  ]) {
    expect(await read({ ...fixture, projectBuild: { ...projectBuild, blockers } })).toBe('unknown')
  }
  for (const invalid of [
    null,
    {},
    false,
    { ...projectBuild, trusted: true },
    { ...projectBuild, outputDigest: fixture.metadata.manifestDigest },
  ])
    expect(await read({ ...fixture, projectBuild: invalid })).toBe('unknown')
})

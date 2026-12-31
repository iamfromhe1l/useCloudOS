import { expect, it } from 'vitest'

import { setupProgress } from './setup-progress'
import { entry, installedEntry } from './store.test.fixtures'

const app = {
  ...installedEntry('files', 'Files'),
  trust: 'unsigned' as const,
  digest: 'b'.repeat(64),
  updateSnapshot: 'a'.repeat(64),
}
const offer = { ...entry('files', 'Files'), digest: 'c'.repeat(64), sizeBytes: 100 }
offer.manifest.metadata.version = '2.0.0'
const catalog = { source: 'local', applications: [offer] }
const registry = { systemApplications: [], applications: [app] }
it('separates a new install, a version review and a missing offer', () => {
  expect(setupProgress(catalog, { ...registry, applications: [] }).step('files').action).toBe(
    'install',
  )
  expect(setupProgress(catalog, registry).step('files')).toMatchObject({
    action: 'update',
    installed: true,
    note: 'Newer in catalog · 1.0.0 → 2.0.0',
  })
  expect(setupProgress(catalog, registry).step('backup')).toMatchObject({
    installed: false,
    offered: false,
  })
  expect(setupProgress(undefined, registry).step('files').installed).toBe(true)
  expect(setupProgress(catalog, undefined).step('files').action).toBeUndefined()
})
it.each([
  { publisherRevoked: true },
  { partial: true },
  { stale: true },
  { status: '' },
  { updateSnapshot: '' },
])('no update advice on %j', (change) => {
  expect(
    setupProgress(catalog, { ...registry, applications: [{ ...app, ...change }] }).step('files')
      .action,
  ).toBeUndefined()
})
it.each([{ withdrawn: true }, { partial: true }, { stale: true }, { digest: '' }])(
  'blocks unavailable offers %j',
  (change) => {
    expect(
      setupProgress({ ...catalog, applications: [{ ...offer, ...change }] }, registry).step('files')
        .offered,
    ).toBe(false)
  },
)
it('does not count duplicate or partial responses', () => {
  expect(setupProgress(catalog, { ...registry, applications: [app, app] }).registryConfirmed).toBe(
    false,
  )
  expect(
    setupProgress({ ...catalog, applications: [offer, offer] }, registry).catalogConfirmed,
  ).toBe(false)
  const partial = { ...registry, partial: true }
  expect(setupProgress(catalog, partial).registryConfirmed).toBe(false)
})

it.each([
  ['failed', 'App reported a failure'],
  ['stopped', 'App stopped'],
  ['running', 'Check app access in Settings'],
])('does not confuse installation with readiness for %s', (status, warning) => {
  const result = setupProgress(catalog, { ...registry, applications: [{ ...app, status }] }).step(
    'files',
  )
  expect(result.installed).toBe(true)
  expect(result.warning).toBe(warning)
})

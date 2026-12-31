import { expect, it } from 'vitest'

import { entry, installedEntry } from './store.test.fixtures'
import { compareVersions, versionRows } from './version-check'

const order = [
  '1.0.0-alpha',
  '1.0.0-alpha.1',
  '1.0.0-alpha.beta',
  '1.0.0-beta',
  '1.0.0-beta.2',
  '1.0.0-beta.11',
  '1.0.0-rc.1',
  '1.0.0',
  '1.0.11',
  '1.1.0',
  '10.0.0',
]
it('orders SemVer including mixed identifiers, exact large numbers and build metadata', () => {
  for (const [i, a] of order.entries())
    for (const [j, b] of order.entries())
      expect(compareVersions(a + '+abc', b + '+001')).toBe(
        i < j ? 'Newer' : i === j ? 'Same precedence' : 'Older',
      )
  expect(compareVersions('9007199254740993.0.0', '9007199254740992.0.0')).toBe('Older')
  expect(compareVersions('1.0.0-A', '1.0.0-a')).toBe('Newer')
  expect(compareVersions('1.0.0-1', '1.0.0-01x')).toBe('Newer')
})
it.each([
  '01.0.0',
  'v1.0.0',
  '1.0.0-01',
  '1.0',
  '1.0.0.0',
  '1.0.0+',
  '1.0.0-x..y',
  '18446744073709551616.0.0',
  '1.2.3 ',
  '1.0.0-λ',
])('rejects %s', (v) => {
  expect(compareVersions('1.0.0', v)).toBe('Unknown')
  expect(compareVersions(v, '1.0.0')).toBe('Unknown')
})
function pair() {
  const old = {
    ...installedEntry('notes', 'Notes'),
    trust: 'unsigned' as const,
    digest: 'a'.repeat(64),
    updateSnapshot: 'b'.repeat(64),
  }
  const next = { ...entry('notes', 'Notes'), digest: 'c'.repeat(64), sizeBytes: 4000 }
  next.manifest.metadata.version = '1.1.0'
  next.manifest.permissions = ['storage.app-data']
  const catalog = { source: 'local', applications: [next] }
  const registry = { systemApplications: [], applications: [old] }
  return { old, next, catalog, registry, read: () => versionRows(catalog, registry)?.[0] }
}
it('compares requested permissions, never revoked grants', () => {
  const { old, read } = pair()
  expect(read()).toMatchObject({ status: 'Newer', added: 1 })
  old.manifest.permissions = ['storage.app-data']
  expect(read()).toMatchObject({ status: 'Newer', added: 0 })
})
it.each([
  { digest: '' },
  { withdrawn: true },
  { publisherRevoked: true },
  { trust: 'missing' },
  { trust: 'verified' },
  { signature: {} },
])('rejects unsupported candidate %#', (p) => {
  const { next, read } = pair()
  Object.assign(next, p)
  expect(read()).toMatchObject({ status: 'Unknown', added: undefined })
})
it('withholds incomplete permissions and revoked publishers', () => {
  const { next, read, old } = pair()
  next.manifest.permissions.push('storage.app-data')
  expect(read()?.status).toBe('Unknown')
  Object.assign(old, { publisherRevoked: true })
  expect(read()?.status).toBe('Trust blocked')
})
it('distinguishes absent and ambiguous rows', () => {
  const { next, catalog, registry, old, read } = pair()
  catalog.applications = []
  expect(read()?.status).toBe('Not listed')
  catalog.applications = [next, next]
  expect(read()).toBeUndefined()
  catalog.applications = [next]
  registry.applications.push(old)
  expect(read()).toBeUndefined()
})
it('rejects partial responses', () => {
  const { catalog, registry } = pair()
  expect(versionRows({ ...catalog, ...{ partial: true } }, registry)).toBeUndefined()
  expect(versionRows(catalog, { ...registry, ...{ stale: true } })).toBeUndefined()
})
it('compares signed packages only with compatible publisher and trust', () => {
  const { next, old, read } = pair()
  const keyId = 'a'.repeat(64)
  Object.assign(old, { trust: 'verified', publisherKey: keyId })
  Object.assign(next, {
    trust: 'verified',
    signature: {
      formatVersion: 1,
      algorithm: 'Ed25519',
      keyId,
      digest: 'd'.repeat(64),
      publisherId: 'demo',
      publisherName: 'Demo',
      publicKey: btoa('k'.repeat(32)),
      signature: btoa('s'.repeat(64)),
    },
  })
  expect(read()?.status).toBe('Newer')
  Object.assign(old, { publisherKey: 'b'.repeat(64) })
  expect(read()?.status).toBe('Unknown')
  Object.assign(old, { publisherKey: keyId })
  next.trust = 'signed'
  expect(read()?.status).toBe('Unknown')
})
it.each([
  { grants: ['storage.shared.write'] },
  { digest: 'c'.repeat(64) },
  { stale: true },
  { partial: true },
  { status: 'unknown' },
  { updateSnapshot: '' },
])('rejects unconfirmed installed row %#', (patch) => {
  const { read, old } = pair()
  Object.assign(old, patch)
  expect(read()?.status).toBe('Unknown')
})

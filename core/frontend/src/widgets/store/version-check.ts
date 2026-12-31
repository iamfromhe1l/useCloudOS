import type { PackageMetadata } from '@usecloud/manifest'

import type { InstalledApplication } from '@/entities/application'

import { validList } from './permission-list'

const numeric = /^[0-9]+$/
function decimal(a: string, b: string) {
  return a.length - b.length || (a === b ? 0 : a < b ? -1 : 1)
}
function parse(version: string) {
  if (typeof version !== 'string') return
  const match =
    /^([0-9]+)\.([0-9]+)\.([0-9]+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(
      version,
    )
  if (!match) return
  const core = match.slice(1, 4)
  const pre = match[4]?.split('.') ?? []
  if (
    core.some((n) => decimal(n, '18446744073709551615') > 0) ||
    [...core, ...pre].some((n) => /^0[0-9]+$/.test(n))
  )
    return
  return { core, pre }
}
export function compareVersions(installed: string, catalog: string) {
  const a = parse(installed),
    b = parse(catalog)
  if (!a || !b) return 'Unknown'
  for (const [i, n] of a.core.entries()) {
    const delta = decimal(n, b.core[i]!)
    if (delta) return delta < 0 ? 'Newer' : 'Older'
  }
  if (!a.pre.length && b.pre.length) return 'Older'
  if (!b.pre.length && a.pre.length) return 'Newer'
  for (const [i, x] of a.pre.entries()) {
    const y = b.pre[i]
    if (y === undefined) return 'Older'
    if (x === y) continue
    const left = numeric.test(x),
      right = numeric.test(y)
    const less = left !== right ? left : left ? decimal(x, y) < 0 : x < y
    return less ? 'Newer' : 'Older'
  }
  return a.pre.length < b.pre.length ? 'Newer' : 'Same precedence'
}

type Catalog = { source: string; applications: PackageMetadata[] }
type Registry = { applications: InstalledApplication[]; systemApplications: unknown[] }
export function unique<T extends PackageMetadata>(items: T[]) {
  if (!Array.isArray(items)) return
  const ids = new Map<string, T>()
  for (const item of items) {
    const m = item?.manifest?.metadata
    if (
      typeof m?.id !== 'string' ||
      m.id.length > 63 ||
      !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(m.id) ||
      ids.has(m.id) ||
      typeof m.name !== 'string' ||
      !m.name.trim()
    )
      return
    ids.set(m.id, item)
  }
  return ids
}
function digest(value: unknown) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
}
// Validate the shape of Core's evidence, never infer trust from the digest.
// The signature covers canonical contents, not the package archive digest.
function signedOffer(next: PackageMetadata) {
  const sig = next.signature
  if (next.trust === 'unsigned') return !('signature' in next)
  return (
    (next.trust === 'verified' || next.trust === 'signed') &&
    !!sig &&
    typeof sig === 'object' &&
    'formatVersion' in sig &&
    sig.formatVersion === 1 &&
    sig.algorithm === 'Ed25519' &&
    digest(sig.keyId) &&
    digest(sig.digest) &&
    [sig.publisherId, sig.publisherName].every(
      (v) => typeof v === 'string' && v.trim() && new TextEncoder().encode(v).length <= 100,
    ) &&
    'publicKey' in sig &&
    typeof sig.publicKey === 'string' &&
    /^[A-Za-z0-9+/]{43}=$/.test(sig.publicKey) &&
    typeof sig.signature === 'string' &&
    /^[A-Za-z0-9+/]{86}==$/.test(sig.signature)
  )
}

export function validOffer(next: PackageMetadata) {
  return (
    digest(next.digest) &&
    !!parse(next.manifest.metadata.version) &&
    typeof next.sizeBytes === 'number' &&
    Number.isInteger(next.sizeBytes) &&
    next.sizeBytes > 0 &&
    next.sizeBytes <= 128 * 1024 * 1024 &&
    !('partial' in next || 'stale' in next || 'withdrawn' in next || 'publisherRevoked' in next) &&
    ['container', 'external', 'native'].includes(next.manifest.runtime?.type) &&
    validList(next.manifest.permissions) &&
    signedOffer(next)
  )
}

function comparable(old: InstalledApplication, next: PackageMetadata) {
  const key = next.signature?.keyId
  return (
    digest(old.digest) &&
    digest(old.updateSnapshot) &&
    validOffer(next) &&
    (old.digest !== next.digest ||
      old.manifest.metadata.version === next.manifest.metadata.version) &&
    !('partial' in old || 'stale' in old) &&
    validList(old.grants) &&
    validList(old.manifest.permissions) &&
    old.grants.every((p) => old.manifest.permissions.includes(p)) &&
    (old.publisherRevoked === undefined || old.publisherRevoked === false) &&
    ['running', 'ready', 'stopped', 'failed'].includes(old.status) &&
    (old.trust === 'unsigned'
      ? !old.publisherKey
      : ['verified', 'signed'].includes(old.trust) &&
        digest(old.publisherKey) &&
        old.publisherKey === key) &&
    (old.trust !== 'verified' || next.trust === 'verified') &&
    old.manifest.runtime?.type === next.manifest.runtime?.type &&
    !!old.manifest.backend === !!next.manifest.backend
  )
}

export function versionRows(catalog: Catalog, registry: Registry) {
  if (
    catalog?.source !== 'local' ||
    Object.keys(catalog).length !== 2 ||
    !Array.isArray(registry?.systemApplications) ||
    Object.keys(registry).length !== 2
  )
    return
  const offers = unique(catalog.applications),
    installed = unique(registry.applications)
  if (!offers || !installed) return
  return Array.from(installed, ([id, old]) => {
    const next = offers.get(id)
    const before = old.manifest.metadata.version
    const after = next?.manifest.metadata.version
    const status =
      old.publisherRevoked === true
        ? 'Trust blocked'
        : !next
          ? 'Not listed'
          : !comparable(old, next)
            ? 'Unknown'
            : compareVersions(before, after!)
    const added =
      status === 'Newer'
        ? next?.manifest.permissions.filter((p) => !old.manifest.permissions.includes(p)).length
        : undefined
    const search = [old, next].flatMap((app) =>
      app
        ? [
            app.manifest.metadata.name,
            app.manifest.metadata.description,
            app.manifest.metadata.author,
          ].filter((v) => typeof v === 'string')
        : [],
    )
    return { id, search, name: old.manifest.metadata.name, before, after, status, added }
  })
}

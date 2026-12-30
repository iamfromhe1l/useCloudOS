import { type Permission, permissionMetadata } from '@usecloud/manifest'

import type { InstalledApplication } from '@/entities/application'

function knownPermissions(values: unknown): values is Permission[] {
  return (
    Array.isArray(values) &&
    values.length <= Object.keys(permissionMetadata).length &&
    new Set(values).size === values.length &&
    values.every((v) => typeof v === 'string' && Object.hasOwn(permissionMetadata, v))
  )
}
function permissions(values: unknown): values is Permission[] {
  return (
    knownPermissions(values) &&
    (!values.includes('storage.shared.write') || values.includes('storage.shared.read'))
  )
}
// Installation or update can leave write without read. Keep known grants revocable.
export function validGrants(app: InstalledApplication) {
  const requested = app?.manifest?.permissions
  return (
    knownPermissions(requested) &&
    knownPermissions(app.grants) &&
    app.grants.every((p) => requested.includes(p))
  )
}
type Row = { id: string; name: string; granted: boolean; blocked: boolean }
export function accessGroups(apps: InstalledApplication[]) {
  const seen = new Set<string>()
  const groups = new Map<Permission, Row[]>()
  for (const app of apps) {
    const meta = app?.manifest?.metadata
    const effective = app?.effectivePermissions
    // The admin projection is the full grant set, including when publisher trust is blocked.
    if (
      !meta ||
      typeof meta.id !== 'string' ||
      !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(meta.id) ||
      seen.has(meta.id) ||
      typeof meta.name !== 'string' ||
      !meta.name.trim() ||
      typeof meta.version !== 'string' ||
      !meta.version.trim() ||
      typeof app.updateSnapshot !== 'string' ||
      !/^[a-f0-9]{64}$/.test(app.updateSnapshot) ||
      !['running', 'ready', 'stopped', 'failed'].includes(app.status) ||
      !['verified', 'signed', 'unsigned'].includes(app.trust) ||
      (app.publisherRevoked !== undefined && typeof app.publisherRevoked !== 'boolean') ||
      !validGrants(app) ||
      !permissions(app.manifest.permissions) ||
      !permissions(effective) ||
      effective.length !== app.grants.length ||
      effective.some((p) => !app.grants.includes(p))
    )
      return
    seen.add(meta.id)
    for (const key of app.manifest.permissions) {
      const rows = groups.get(key) ?? []
      rows.push({
        id: meta.id,
        name: meta.name,
        granted: app.grants.includes(key),
        blocked: app.publisherRevoked === true,
      })
      groups.set(key, rows)
    }
  }
  return Array.from(groups, ([key, rows]) => ({ key, rows, ...permissionMetadata[key] })).sort(
    (a, b) => a.key.localeCompare(b.key),
  )
}

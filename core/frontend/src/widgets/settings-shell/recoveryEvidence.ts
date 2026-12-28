import type { InstalledApplication } from '@/entities/application'

import type { MigrationApp } from './migrationInventory'

function evidence(app?: InstalledApplication) {
  const kind = app?.manifest?.runtime?.type
  const runtime =
    kind === 'native'
      ? 'Native'
      : kind === 'container'
        ? 'Container'
        : kind === 'external'
          ? 'External'
          : 'Runtime unknown'
  const permissions = app?.manifest?.permissions
  const known =
    Array.isArray(permissions) &&
    permissions.every((value) => typeof value === 'string' && value.length > 0)
  return {
    runtime,
    data: !known
      ? 'Declaration unknown'
      : permissions.includes('storage.app-data')
        ? 'App data declared'
        : 'No app-data declaration',
    shared:
      known &&
      permissions.some(
        (value) => value === 'storage.shared.read' || value === 'storage.shared.write',
      ),
    revoked: app?.publisherRevoked === true,
  }
}

// Keep the portable allowlist and its order. Ambiguous IDs cannot identify a declaration.
export function recoveryEvidence(apps: MigrationApp[], registry: InstalledApplication[]) {
  const byID = new Map<string, InstalledApplication | undefined>()
  for (const entry of registry) {
    const id = entry?.manifest?.metadata?.id
    if (id) byID.set(id, byID.has(id) ? undefined : entry)
  }
  return apps.map(({ id }) => evidence(byID.get(id)))
}

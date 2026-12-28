import type { InstalledApplication } from '@/entities/application'
import type { Filesystem } from '@/entities/storage'

export type AppState =
  'missing' | 'unknown' | 'running' | 'stopped' | 'failed' | 'restricted' | 'installed'
export function appState(apps: InstalledApplication[], id: 'files' | 'backup'): AppState {
  const matches = apps.filter((a) => a.manifest.metadata.id === id)
  if (!matches.length) return 'missing'
  const [app] = matches
  if (matches.length !== 1 || !app) return 'unknown'
  if (app.status === 'failed' || app.status === 'stopped') return app.status
  if (app.status !== 'running') return 'installed'
  const grants = app.effectivePermissions ?? app.grants
  if (
    app.publisherRevoked ||
    !app.manifest.frontend ||
    !grants?.includes('storage.shared.read') ||
    (id === 'backup' && !grants.includes('background.run'))
  )
    return 'restricted'
  return 'running'
}

export function setupNeeded(apps: InstalledApplication[] | undefined) {
  if (!apps) return false
  if (!apps.length) return true
  const files = appState(apps, 'files'),
    backup = appState(apps, 'backup')
  // Leave an unrelated, intentionally app-only desktop alone.
  return (
    !(files === 'missing' && backup === 'missing') && !(files === 'running' && backup === 'running')
  )
}

export function dataMountWarning(disk: Filesystem | undefined, current: boolean) {
  if (disk?.mount_point !== '/data' || disk.mount_mode !== 'read-only') return undefined
  return current ? 'read-only' : 'unconfirmed'
}

export function storageHint(
  disk: Filesystem | undefined,
  current: boolean,
  capacityValid: boolean,
) {
  if (!current) return { hint: 'Capacity unconfirmed', priority: true }
  if (dataMountWarning(disk, current) === 'read-only')
    return { hint: '/data · Read-only mount', priority: true }
  if (!disk || !capacityValid) return { hint: '/data · Capacity unknown', priority: true }
  if (!disk.available_bytes) return { hint: '/data · No space available', priority: true }
  return {
    hint:
      '/data · ' + (disk.mount_mode === 'read-write' ? 'Read-write mount' : 'Capacity reported'),
    priority: false,
  }
}

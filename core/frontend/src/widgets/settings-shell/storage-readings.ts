import type { Filesystem, FilesystemsResponse } from '@/entities/storage'
import { formatBytes } from '@/shared/lib'

import { capacityAt } from './storage-capacity'

export const locations = ['/data', '/'] as const
type Location = (typeof locations)[number]

function location(rows: Filesystem[], path: Location) {
  const matches = rows.filter((row) => row?.mount_point === path)
  const row = matches[0]
  if (!row) return 'Location not reported'
  if (matches.length !== 1) return 'Duplicate location'
  const capacity = capacityAt(row)
  const relation = row.root_mount_relation
  const mode = row.mount_mode
  if (
    !capacity ||
    typeof row.filesystem !== 'string' ||
    !row.filesystem.trim() ||
    !Number.isFinite(row.usage_percent) ||
    row.usage_percent < 0 ||
    row.usage_percent > 100 ||
    (mode !== undefined && mode !== 'read-only' && mode !== 'read-write' && mode !== 'unknown') ||
    (path === '/' && relation !== undefined) ||
    (relation !== undefined &&
      relation !== 'same' &&
      relation !== 'different' &&
      relation !== 'unknown')
  )
    return 'Invalid reading'
  return {
    ...capacity,
    filesystem: row.filesystem,
    relation,
    mode: mode === 'read-only' ? 'Read-only' : mode === 'read-write' ? 'Read-write' : 'Unknown',
  }
}

export function reading(response: FilesystemsResponse) {
  if (!Array.isArray(response?.filesystems)) throw new Error('Invalid storage response')
  return {
    at: new Date(),
    '/': location(response.filesystems, '/'),
    '/data': location(response.filesystems, '/data'),
  }
}
export type Reading = ReturnType<typeof reading>

export function signedBytes(delta: number) {
  return (delta > 0 ? '+' : delta < 0 ? '−' : '') + formatBytes(Math.abs(delta))
}

export function compareLocation(first: Reading, last: Reading, path: Location) {
  const a = first[path],
    b = last[path]
  if (typeof a === 'string') return { reason: 'First: ' + a }
  if (typeof b === 'string') return { reason: 'Second: ' + b }
  const access = a.mode === b.mode ? a.mode : a.mode + ' → ' + b.mode
  if (a.filesystem !== b.filesystem) return { access, reason: 'Filesystem changed' }
  if (a.total !== b.total) return { access, reason: 'Capacity changed' }
  if (path === '/data') {
    if (!a.relation || !b.relation || a.relation === 'unknown' || b.relation === 'unknown')
      return { access, reason: 'Mount relationship unknown' }
    if (a.relation !== b.relation) return { access, reason: 'Mount relationship changed' }
  }
  return {
    access,
    metrics: (['used', 'available'] as const).map((key) => ({
      label: key === 'used' ? 'Used' : 'Available',
      before: a[key],
      after: b[key],
      delta: signedBytes(b[key] - a[key]),
    })),
  }
}

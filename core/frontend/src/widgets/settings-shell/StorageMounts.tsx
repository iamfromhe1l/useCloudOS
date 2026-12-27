import type { Filesystem } from '@/entities/storage'
import { formatBytes } from '@/shared/lib'
import { StatusChip, TonalSurface } from '@/shared/ui'

import { capacityAt } from './storage-capacity'

function MountRow({ row, label }: { row: Filesystem; label: string }) {
  const capacity = capacityAt(row)
  return (
    <div className="flex flex-wrap items-center gap-2">
      <dt className="font-semibold">{label}</dt>
      <dd>{mode(row)}</dd>
      {capacity && (
        <dd className="text-on-surface-variant">{formatBytes(capacity.available)} available</dd>
      )}
    </div>
  )
}

function mode(row: Filesystem) {
  if (row.mount_mode === 'read-only') return <StatusChip tone="warning">Read-only</StatusChip>
  if (row.mount_mode === 'read-write') return 'Read-write'
  return 'Mode unknown'
}

export function StorageMounts({ rows, current }: { rows: Filesystem[]; current: boolean }) {
  const root = rows.find((row) => row.mount_point === '/')
  const data = rows.find((row) => row.mount_point === '/data')
  if (!root && !data) return null
  const relation = root && data?.root_mount_relation
  const readOnly = [root, data].some((row) => row?.mount_mode === 'read-only')
  const readWrite = [root, data].some((row) => row?.mount_mode === 'read-write')
  return (
    <div role="status" className="text-body-small wrap-anywhere">
      {!current ? (
        <p>Mount information is unconfirmed.</p>
      ) : (
        <TonalSurface className="space-y-2">
          <h4 className="text-title-medium font-semibold">Storage access</h4>
          {!root && data && <p>System space was not reported. Mounts cannot be compared.</p>}
          {root &&
            data &&
            (relation === 'same' ? (
              <p>
                System and data share one mount. Space used in one location can reduce space in the
                other.
              </p>
            ) : relation === 'different' ? (
              <p>System and data use different mounts. They may still share a physical drive.</p>
            ) : (
              <p>Whether system and data share a mount is unknown.</p>
            ))}
          <dl className="flex flex-wrap gap-x-6 gap-y-2">
            {data && <MountRow row={data} label="Data space" />}
            {root && <MountRow row={root} label="System space" />}
          </dl>
          {readOnly && (
            <p className="font-semibold">
              Files cannot be saved on a read-only mount. Ask the server owner for help.
            </p>
          )}
          {readWrite && (
            <p className="text-on-surface-variant">
              On read-write mounts, accounts and apps can still lack permission to save files.
            </p>
          )}
        </TonalSurface>
      )}
    </div>
  )
}

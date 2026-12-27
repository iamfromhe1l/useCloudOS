import type { Filesystem } from '@/entities/storage'
import { StatusChip, TonalSurface } from '@/shared/ui'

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
            {data && (
              <div className="flex flex-wrap items-center gap-2">
                <dt>Data space</dt>
                <dd className="font-semibold">{mode(data)}</dd>
              </div>
            )}
            {root && (
              <div className="flex flex-wrap items-center gap-2">
                <dt>System space</dt>
                <dd className="font-semibold">{mode(root)}</dd>
              </div>
            )}
          </dl>
          {readOnly && (
            <p className="font-semibold">
              Files cannot be saved on a read-only mount, even with free space. Check with the
              server owner before copying.
            </p>
          )}
          {readWrite && (
            <p className="text-on-surface-variant">
              Read-write describes the mount. Your account or app may still lack permission to save
              files.
            </p>
          )}
        </TonalSurface>
      )}
    </div>
  )
}

import { permissionMetadata } from '@usecloud/manifest'

import { StatusChip } from '@/shared/ui'

import { type Permission, validList } from './permission-list'

export function CatalogAccess({
  requested,
  previous,
  catalogStale,
}: {
  requested: Permission[]
  previous?: Permission[]
  catalogStale: boolean
}) {
  const original = validList(previous) && validList(requested) ? previous : undefined
  return requested.length === 0 ? (
    <p className="text-body-medium">
      {catalogStale
        ? 'No permissions requested in the last known package information.'
        : 'No permissions requested by this package.'}
    </p>
  ) : (
    <ul className="grid gap-1">
      {requested.map((id) => (
        <li key={id} className="rounded-shape-row bg-surface-container-high p-3 wrap-anywhere">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <p className="text-label-large">{permissionMetadata[id].title}</p>
            {original && !original.includes(id) && (
              <StatusChip tone="warning">New request</StatusChip>
            )}
          </div>
          {permissionMetadata[id].description !== permissionMetadata[id].title && (
            <p className="mt-1 text-body-small text-on-surface-variant">
              {permissionMetadata[id].description}
            </p>
          )}
        </li>
      ))}
    </ul>
  )
}

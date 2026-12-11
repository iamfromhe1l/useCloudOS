import { Icon } from '@usecloud/ui'

import { formatBytes } from '@/entities/file-entry'

import type { StorageCapacity } from './storage-capacity'

/** One confirmed location, not a catalogue of unsupported destinations. */
export function FileStorageLocations({
  path,
  navigate,
  capacity,
}: {
  path: string
  capacity: StorageCapacity
  navigate: (path: string) => void
}) {
  return (
    <aside className="files-rail" aria-label="Storage locations">
      <p className="text-label-medium text-on-surface-variant">Storage</p>
      <button
        type="button"
        aria-label="Open Shared storage root"
        aria-current={!path ? 'location' : undefined}
        onClick={() => navigate('')}
        className="flex min-h-11 min-w-0 items-center gap-3 rounded-shape-control bg-secondary-container px-3 py-2 text-left text-label-large text-on-secondary-container"
      >
        <Icon name="hardDrive" className="size-5 shrink-0" />
        <span className="wrap-anywhere">Shared storage</span>
      </button>
      {path && (
        <div className="min-w-0 space-y-1 px-3 py-2">
          <p className="text-label-medium text-on-surface-variant">Current folder</p>
          <p className="text-body-medium wrap-anywhere">{path}</p>
        </div>
      )}
      {capacity.status !== 'unknown' ? (
        <div className="files-capacity">
          <p className="text-label-medium text-on-surface-variant">
            {capacity.status === 'last-known'
              ? 'Last known shared storage'
              : 'Available shared storage'}
          </p>
          <meter
            aria-label={
              capacity.status === 'last-known'
                ? 'Last known shared storage'
                : 'Available shared storage'
            }
            min={0}
            max={capacity.totalBytes}
            value={capacity.availableBytes}
          />
          <p className="text-body-small">
            {formatBytes(capacity.availableBytes)} of {formatBytes(capacity.totalBytes)} available
          </p>
        </div>
      ) : (
        <p className="files-capacity text-body-small">Storage capacity unknown</p>
      )}
    </aside>
  )
}

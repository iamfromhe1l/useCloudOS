import { Icon } from '@usecloud/ui'

import { formatBytes } from '@/entities/file-entry'

import { formatAvailablePercent, type StorageCapacity } from './storage-capacity'

/** One confirmed location, not a catalogue of unsupported destinations. */
export function FileStorageLocations({
  path,
  navigate,
  capacity,
  children,
}: {
  children?: React.ReactNode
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
      {children}
      {capacity.status !== 'unknown' ? (
        <div className="files-capacity">
          <p className="text-label-medium text-on-surface-variant">
            {capacity.status === 'last-known'
              ? 'Last known shared storage'
              : 'Available shared storage'}
          </p>
          <p className="text-title-large font-semibold tabular-nums">
            {formatAvailablePercent(capacity.availablePercent)} available
          </p>
          <div
            role="meter"
            aria-label={
              capacity.status === 'last-known'
                ? 'Last known shared storage'
                : 'Available shared storage'
            }
            aria-valuemin={0}
            aria-valuemax={capacity.totalBytes}
            aria-valuenow={capacity.availableBytes}
            aria-valuetext={
              formatAvailablePercent(capacity.availablePercent) +
              ' available; ' +
              formatBytes(capacity.availableBytes) +
              ' of ' +
              formatBytes(capacity.totalBytes)
            }
            className="uc-progress-track h-3 overflow-hidden rounded-full bg-surface-container-highest"
          >
            <span
              aria-hidden="true"
              className="uc-progress-fill block h-full rounded-full bg-primary"
              style={{ width: capacity.availablePercent + '%' }}
            />
          </div>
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

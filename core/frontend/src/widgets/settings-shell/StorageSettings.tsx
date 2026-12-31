import { type Filesystem, useFilesystems } from '@/entities/storage'
import { ApiError } from '@/shared/api'
import { formatBytes, formatPercentage, useConfirmedRead } from '@/shared/lib'
import {
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  PillButton,
  Progress,
  TonalSurface,
} from '@/shared/ui'

import { PackageSpace } from './PackageSpace'
import { capacityAt } from './storage-capacity'
import { LocationAdvice, StorageEstimate } from './StorageCapacity'
import { StorageComparison } from './StorageComparison'
import { StorageInventory } from './StorageInventory'
import { StorageMounts } from './StorageMounts'

function CapacityValue({
  label,
  bytes,
  prominent = false,
}: {
  label: string
  bytes: number
  prominent?: boolean
}) {
  return (
    <div className="min-w-0">
      <dt className="text-body-small text-on-surface-variant">{label}</dt>
      <dd
        className={
          prominent
            ? 'text-headline-large font-semibold [overflow-wrap:anywhere] text-primary tabular-nums'
            : 'text-title-medium font-semibold [overflow-wrap:anywhere]'
        }
      >
        {formatBytes(bytes)}
      </dd>
    </div>
  )
}

function FilesystemCard({ filesystem, current }: { filesystem: Filesystem; current: boolean }) {
  const capacity = capacityAt(filesystem)
  const path = filesystem.mount_point
  const title = path === '/' ? 'System space' : path === '/data' ? 'Data space' : 'Other space'
  const percent = filesystem.usage_percent
  const showUsage = Number.isFinite(percent) && percent >= 0 && percent <= 100 && capacity !== null
  return (
    <TonalSurface
      className={
        path === '/data'
          ? 'space-y-3 rounded-ss-[var(--shape-hero-major)] bg-surface-container-high'
          : 'space-y-3'
      }
      role="group"
      aria-label={title + ' (filesystem ' + path + ')'}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span
          className={
            path === '/data'
              ? 'grid size-11 shrink-0 place-items-center rounded-shape-panel-inner bg-primary-container text-on-primary-container'
              : 'grid size-11 shrink-0 place-items-center rounded-shape-panel-inner bg-secondary-container text-on-secondary-container'
          }
        >
          <Icon name="hardDrive" className="size-6" />
        </span>
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <h4 className="text-title-medium font-semibold">{title}</h4>
          <p className="text-body-small text-on-surface-variant">
            Path {path} · {filesystem.filesystem}
          </p>
        </div>
      </div>
      {capacity && (
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,7rem),1fr))] items-end gap-3">
          <CapacityValue
            label="Available"
            bytes={filesystem.available_bytes}
            prominent={path === '/data'}
          />
          <CapacityValue label="Capacity" bytes={filesystem.total_bytes} />
          <CapacityValue label="Used" bytes={filesystem.used_bytes} />
        </dl>
      )}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-body-small">
          <span className="text-on-surface-variant">Space used</span>
          <span className="font-semibold">
            {showUsage ? formatPercentage(percent) : 'Not available'}
          </span>
        </div>
        {showUsage && (
          <Progress value={percent} label={'Space used at ' + filesystem.mount_point} />
        )}
      </div>
      <LocationAdvice row={filesystem} current={current} />
    </TonalSurface>
  )
}

export function StorageSettings({
  adminId,
  subject,
  checking,
}: {
  adminId?: string
  subject?: string
  checking?: boolean
}) {
  const query = useFilesystems()
  const filesystems = Array.isArray(query.data?.filesystems) ? query.data.filesystems : undefined
  const valid =
    filesystems?.every(
      (row) =>
        typeof row?.mount_point === 'string' &&
        row.mount_point.startsWith('/') &&
        typeof row.filesystem === 'string' &&
        row.filesystem.trim(),
    ) && new Set(filesystems.map((row) => row.mount_point)).size === filesystems.length
  const hasReadings = filesystems !== undefined && valid
  const unavailable = query.isError || (query.isSuccess && !hasReadings)
  const failure = query.failureReason ?? query.error
  const denied = failure instanceof ApiError && [401, 403].includes(failure.status)
  const paused = query.fetchStatus === 'paused'
  const busy = query.isFetching || query.isPending || paused
  const current = useConfirmedRead(query)
  return (
    <div className="min-w-0 space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 max-[320px]:basis-full">
          <h2 className="text-title-large font-semibold">Storage</h2>
          <p className="mt-1 text-body-small text-on-surface-variant">
            See reported space without changing storage.
          </p>
        </div>
        <PillButton
          tone="neutral"
          aria-disabled={busy || undefined}
          onClick={() => {
            if (!busy) void query.refetch()
          }}
          icon={<Icon name="refresh" className="size-4 shrink-0" />}
        >
          {paused ? 'Waiting…' : busy ? 'Reading…' : unavailable ? 'Retry' : 'Refresh'}
        </PillButton>
      </header>
      {adminId && <StorageInventory key={adminId} adminId={adminId} />}
      {adminId && !denied && <PackageSpace key={`packages:${adminId}`} owner={adminId} />}
      {paused && (
        <LoadingState
          message={
            hasReadings
              ? 'Waiting for connection. Showing last known readings; current usage is unconfirmed.'
              : 'Waiting for connection. Storage information is unavailable until the read resumes.'
          }
        />
      )}
      {!paused && query.isPending && <LoadingState message="Reading storage…" />}
      {!paused && unavailable && (
        <ErrorState
          title={hasReadings ? 'Could not refresh storage' : 'Storage unavailable'}
          message={
            hasReadings
              ? 'Showing last known readings. Current usage could not be confirmed.'
              : 'Storage usage could not be read. Select Retry to try again.'
          }
        />
      )}
      {hasReadings && (
        <section aria-label="Filesystem readings" aria-busy={busy} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-title-medium font-semibold">Storage by location</h3>
            {query.isFetching && (
              <p role="status" className="text-body-small text-on-surface-variant">
                Refreshing readings… Showing last known readings.
              </p>
            )}
          </div>
          {query.isSuccess &&
            query.fetchStatus === 'idle' &&
            filesystems.length > 0 &&
            current &&
            !filesystems.some((filesystem) => filesystem.mount_point === '/data') && (
              <div className="rounded-shape-panel-inner bg-surface-container-low p-3">
                <p className="text-label-large font-semibold">Data space not reported</p>
                <p className="mt-1 text-body-small text-on-surface-variant">
                  No reading for /data. Other readings do not confirm free data space.
                </p>
              </div>
            )}
          <StorageMounts rows={filesystems} current={current} />
          <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,22rem),1fr))] gap-1">
            {filesystems.length === 0 ? (
              <EmptyState
                title={
                  busy || unavailable ? 'No filesystems in last reading' : 'No filesystems reported'
                }
                message={
                  busy || unavailable
                    ? 'No capacity readings were returned in the last reading.'
                    : 'No capacity readings were returned by Core.'
                }
              />
            ) : (
              [...filesystems]
                .sort(
                  (a, b) => Number(b.mount_point === '/data') - Number(a.mount_point === '/data'),
                )
                .map((filesystem) => (
                  <FilesystemCard
                    key={filesystem.mount_point}
                    filesystem={filesystem}
                    current={current}
                  />
                ))
            )}
          </div>
          {filesystems.length > 0 && <StorageEstimate rows={filesystems} current={current} />}
          <p className="text-body-small text-on-surface-variant">
            Locations can share a filesystem, so capacities are not added together. Some space may
            be reserved by the system. These readings are not per-app limits or a disk health check.
          </p>
        </section>
      )}
      {subject && !denied && <StorageComparison key={subject} checking={checking} />}
    </div>
  )
}

import { type Filesystem, useFilesystems } from '@/entities/storage'
import { formatBytes, formatPercentage } from '@/shared/lib'
import {
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  PillButton,
  Progress,
  TonalSurface,
} from '@/shared/ui'

function CapacityValue({ label, bytes }: { label: string; bytes: number }) {
  return (
    <div className="min-w-0">
      <dt className="text-body-small text-on-surface-variant">{label}</dt>
      <dd className="text-title-medium font-semibold [overflow-wrap:anywhere]">
        {formatBytes(bytes)}
      </dd>
    </div>
  )
}

function FilesystemCard({ filesystem }: { filesystem: Filesystem }) {
  const percent = filesystem.usage_percent
  const showUsage =
    Number.isFinite(percent) &&
    percent >= 0 &&
    percent <= 100 &&
    Number.isFinite(filesystem.total_bytes) &&
    filesystem.total_bytes > 0
  return (
    <TonalSurface
      className="space-y-4"
      role="group"
      aria-label={'Filesystem ' + filesystem.mount_point}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-shape-medium bg-tertiary-container text-on-tertiary-container">
          <Icon name="hardDrive" className="size-6" />
        </span>
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <h4 className="text-title-medium font-semibold">{filesystem.mount_point}</h4>
          <p className="text-body-small text-on-surface-variant">
            {filesystem.filesystem} · Filesystem
          </p>
        </div>
      </div>
      <dl className="grid grid-cols-3 gap-3">
        <CapacityValue label="Capacity" bytes={filesystem.total_bytes} />
        <CapacityValue label="Used" bytes={filesystem.used_bytes} />
        <CapacityValue label="Available" bytes={filesystem.available_bytes} />
      </dl>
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
    </TonalSurface>
  )
}

export function StorageSettings() {
  const query = useFilesystems()
  const filesystems = Array.isArray(query.data?.filesystems) ? query.data.filesystems : undefined
  const hasReadings = filesystems !== undefined
  const unavailable = query.isError || (query.isSuccess && !hasReadings)
  return (
    <div className="min-w-0 space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-title-large font-semibold">Storage</h2>
          <p className="mt-1 text-body-small text-on-surface-variant">
            Read-only filesystem usage reported by Core.
          </p>
        </div>
        <PillButton
          tone="neutral"
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
          icon={<Icon name="refresh" className="size-4 shrink-0" />}
        >
          {query.isFetching ? 'Reading…' : unavailable ? 'Retry' : 'Refresh'}
        </PillButton>
      </header>
      {query.isPending && <LoadingState message="Reading storage…" />}
      {unavailable && (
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
        <section
          aria-label="Filesystem readings"
          aria-busy={query.isFetching}
          className="space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-title-medium font-semibold">Reported filesystems</h3>
            {query.isFetching && (
              <p role="status" className="text-body-small text-on-surface-variant">
                Refreshing readings…
              </p>
            )}
          </div>
          {filesystems.length === 0 ? (
            <EmptyState
              title={unavailable ? 'No filesystems in last reading' : 'No filesystems reported'}
              message="No capacity readings were returned by Core."
            />
          ) : (
            filesystems.map((filesystem) => (
              <FilesystemCard key={filesystem.mount_point} filesystem={filesystem} />
            ))
          )}
          <p className="text-body-small text-on-surface-variant">
            Available space may exclude reserved blocks. Mount points can share a filesystem, so
            capacities are not added together. This view does not report physical disk health.
          </p>
        </section>
      )}
    </div>
  )
}

import { Icon, PillButton, StatusChip } from '@/shared/ui'

export function ReadingStatus({
  label,
  query,
}: {
  label: string
  query: {
    isPaused: boolean
    isFetching: boolean
    isError: boolean
    dataUpdatedAt: number
    refetch: () => Promise<unknown>
  }
}) {
  const time = new Date(query.dataUpdatedAt)
  return (
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-body-small">
      <span
        role="status"
        className="flex min-w-0 flex-wrap items-center gap-2 wrap-anywhere text-on-surface-variant"
      >
        <StatusChip
          tone={query.isPaused || query.isError ? 'warning' : query.isFetching ? 'info' : 'neutral'}
        >
          {query.isPaused
            ? 'Offline. Showing saved ' + label
            : query.isError
              ? 'Refresh failed. Showing saved ' + label
              : query.isFetching
                ? 'Refreshing ' + label + '…'
                : label === 'logs'
                  ? 'Logs read'
                  : 'Stats read'}
        </StatusChip>
        <time dateTime={time.toISOString()}>
          {label === 'logs' ? time.toLocaleString() : time.toLocaleTimeString()}
        </time>
      </span>
      <PillButton
        icon={<Icon name="refresh" className="size-5" />}
        tone="quiet"
        aria-disabled={query.isFetching || query.isPaused}
        onClick={() => {
          if (!query.isFetching && !query.isPaused) void query.refetch()
        }}
      >
        Refresh {label}
      </PillButton>
    </div>
  )
}

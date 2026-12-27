import { PillButton } from '@/shared/ui'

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
      <span role="status" className={query.isError ? 'text-error' : 'text-on-surface-variant'}>
        {query.isPaused
          ? 'Offline. Showing saved ' + label
          : query.isError
            ? 'Refresh failed. Showing saved ' + label
            : query.isFetching
              ? 'Refreshing ' + label + '…'
              : label === 'logs'
                ? 'Logs read'
                : label}
        {' · '}
        <time dateTime={time.toISOString()}>
          {label === 'logs' ? time.toLocaleString() : time.toLocaleTimeString()}
        </time>
      </span>
      <PillButton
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

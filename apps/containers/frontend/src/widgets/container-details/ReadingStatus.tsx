import { PillButton } from '@/shared/ui'

export function ReadingStatus({
  label,
  query,
}: {
  label: string
  query: {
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
        {query.isError
          ? 'Refresh failed. Showing saved ' + label
          : query.isFetching
            ? 'Refreshing ' + label + '…'
            : label}
        {' · '}
        <time dateTime={time.toISOString()}>{time.toLocaleTimeString()}</time>
      </span>
      <PillButton
        tone="quiet"
        aria-disabled={query.isFetching}
        onClick={() => {
          if (!query.isFetching) void query.refetch()
        }}
      >
        Refresh {label}
      </PillButton>
    </div>
  )
}

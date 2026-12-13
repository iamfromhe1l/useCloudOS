import type { OperationSummary } from '@/shared/api'

function statusLabel(status: string) {
  switch (status) {
    case 'running':
      return 'In progress'
    case 'succeeded':
      return 'Completed'
    case 'failed':
      return 'Failed'
    case 'cancelled':
      return 'Cancelled'
    case 'interrupted':
      return 'Interrupted'
    case 'skipped':
      return 'Skipped'
    default:
      return 'Status unknown'
  }
}

function parseStartedAt(value: unknown) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/.test(value)
  ) {
    return null
  }
  const timestamp = new Date(value)
  if (
    Number.isNaN(timestamp.getTime()) ||
    timestamp.toISOString().slice(0, 19) !== value.slice(0, 19)
  ) {
    return null
  }
  return timestamp
}

export function LatestOperation({ operation }: { operation?: OperationSummary }) {
  if (!operation) return null
  const kind =
    operation.kind === 'backup'
      ? 'Backup'
      : operation.kind === 'check'
        ? 'Integrity check'
        : 'Operation'
  const startedAt = parseStartedAt(operation.startedAt)
  const status = kind === 'Operation' ? 'Status unknown' : statusLabel(operation.status)

  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-shape-control border border-outline-variant px-3 py-2 text-sm">
      <span className="font-medium text-on-surface">Latest: {kind}</span>
      <span className="text-on-surface-variant" role="status">
        {status}
      </span>
      {startedAt && (
        <time dateTime={startedAt.toISOString()} className="text-on-surface-variant">
          {startedAt.toLocaleString()}
        </time>
      )}
    </div>
  )
}

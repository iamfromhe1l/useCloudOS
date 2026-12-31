import { StatusChip } from '@usecloud/ui'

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

export function LatestOperation({
  operation,
  stale = false,
}: {
  operation?: OperationSummary
  stale?: boolean
}) {
  if (!operation) return null
  const kind =
    operation.kind === 'check-subset' && operation.part
      ? `Partial check · Group ${operation.part} of 8`
      : operation.kind === 'backup'
        ? 'Backup'
        : operation.kind === 'check'
          ? 'Integrity check'
          : 'Operation'
  const startedAt = parseStartedAt(operation.startedAt)
  const status = stale || kind === 'Operation' ? 'Status unknown' : statusLabel(operation.status)

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-shape-large bg-surface-container p-4 [overflow-wrap:anywhere]">
      <span className="text-title-medium font-semibold">
        {stale ? 'Last known' : 'Latest'}: {kind}
      </span>
      <StatusChip
        tone={
          status === 'In progress'
            ? 'info'
            : status === 'Completed'
              ? 'success'
              : status === 'Failed'
                ? 'error'
                : status === 'Interrupted'
                  ? 'warning'
                  : 'neutral'
        }
      >
        <span role="status">{status}</span>
      </StatusChip>
      {startedAt && (
        <time dateTime={startedAt.toISOString()} className="text-sm text-on-surface-variant">
          {startedAt.toLocaleString()}
        </time>
      )}
    </div>
  )
}

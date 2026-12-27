import { type UpdateResult, useUpdateHistory } from '@/entities/application'
import { useConfirmedRead } from '@/shared/lib'
import { ErrorState, OperationHistoryRow, PillButton, SettingsSection, Skeleton } from '@/shared/ui'

const labels: Record<UpdateResult, string> = {
  success: 'Updated',
  rejected: 'Not applied',
  rolled_back: 'Previous version restored',
  recovery_required: 'Recovery required',
}

export function UpdateHistory({ id, installed }: { id: string; installed: boolean }) {
  const { admin, history } = useUpdateHistory(id, installed)
  const confirmed = useConfirmedRead(history)
  if (!admin || !installed) return null
  return (
    <SettingsSection
      title="Update history"
      description="Past outcomes for this app, newest first. Records do not identify the target version or confirm the current state."
    >
      {history.isPending || history.fetchStatus !== 'idle' ? (
        <div role="status" aria-label="Loading update history">
          <Skeleton className="h-10" />
        </div>
      ) : history.isError ||
        !confirmed ||
        !Array.isArray(history.data?.entries) ||
        history.data.entries.some(
          (entry) =>
            !entry ||
            typeof entry.result !== 'string' ||
            !Object.hasOwn(labels, entry.result) ||
            typeof entry.occurredAt !== 'string' ||
            !Number.isFinite(Date.parse(entry.occurredAt)),
        ) ? (
        <ErrorState
          message="Update history is unavailable."
          action={<PillButton onClick={() => history.refetch()}>Retry history</PillButton>}
        />
      ) : history.data.entries.length === 0 ? (
        <p className="text-body-medium">No recorded updates.</p>
      ) : (
        <ol className="divide-y divide-outline-variant">
          {history.data.entries.map(({ occurredAt, result }, index) => (
            <OperationHistoryRow
              className="gap-x-4 gap-y-1 py-2 text-body-medium"
              key={index}
              trailing={
                <time className="text-on-surface-variant" dateTime={occurredAt}>
                  {new Date(occurredAt).toLocaleString()}
                </time>
              }
            >
              {index === 0 && <span className="text-label-large">Latest recorded outcome · </span>}
              <span>{labels[result]}</span>
            </OperationHistoryRow>
          ))}
        </ol>
      )}
    </SettingsSection>
  )
}

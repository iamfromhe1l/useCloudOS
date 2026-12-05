import { type UpdateResult, useUpdateHistory } from '@/entities/application'
import { ErrorState, OperationHistoryRow, PillButton, SettingsSection, Skeleton } from '@/shared/ui'

const labels: Record<UpdateResult, string> = {
  success: 'Updated',
  rejected: 'Not applied',
  rolled_back: 'Previous version restored',
  recovery_required: 'Recovery required',
}

export function UpdateHistory({ id, installed }: { id: string; installed: boolean }) {
  const { admin, history } = useUpdateHistory(id, installed)
  if (!admin || !installed) return null
  return (
    <SettingsSection title="Update history" description="Recent outcomes recorded by Core.">
      {history.isPending ? (
        <div role="status" aria-label="Loading update history">
          <Skeleton className="h-10" />
        </div>
      ) : history.isError ? (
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
              {labels[result]}
            </OperationHistoryRow>
          ))}
        </ol>
      )}
    </SettingsSection>
  )
}

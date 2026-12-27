import { useContainerLogs } from '@/entities/container'
import { ErrorState, LoadingState, RetryAction, TerminalPanel } from '@/shared/ui'

import { ReadingStatus } from './ReadingStatus'
export function ContainerLogsView({ id }: { id: string }) {
  const query = useContainerLogs(id)
  if (query.isPending) return <LoadingState />
  if (!query.data)
    return (
      <ErrorState
        action={<RetryAction onRetry={() => void query.refetch()} />}
        message="Failed to load container logs."
      />
    )
  return (
    <>
      {' '}
      <ReadingStatus label="logs" query={query} />{' '}
      <section aria-label="Container logs">
        {query.data.truncated && (
          <p role="status" className="mb-3 text-warning">
            Only part of the log is available.
          </p>
        )}
        <TerminalPanel tabIndex={0} aria-label="Container log output">
          {query.data.logs || 'No log output.'}
        </TerminalPanel>
      </section>
    </>
  )
}

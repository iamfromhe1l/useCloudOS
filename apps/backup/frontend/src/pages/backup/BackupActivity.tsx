import { OperationHistoryRow } from '@usecloud/ui'
import { useId } from 'react'

import type { Job, OperationSummary } from '@/shared/api'

import { LatestOperation } from './LatestOperation'

function explanation(status: Job['status']) {
  switch (status) {
    case 'running':
      return 'The operation has not finished.'
    case 'succeeded':
      return 'The operation completed.'
    case 'failed':
      return 'The operation did not complete successfully.'
    case 'interrupted':
      return 'The operation stopped before completion.'
    case 'cancelled':
      return 'The operation was cancelled.'
    case 'skipped':
      return 'The operation was not run.'
    default:
      return 'The outcome is not known.'
  }
}

export function BackupActivity({
  jobs,
  className,
  latestOperation,
  stateUnavailable,
}: {
  jobs: Job[]
  className: string
  latestOperation?: OperationSummary
  stateUnavailable: boolean
}) {
  const heading = useId()
  const history = useId()
  const runningUnconfirmed = stateUnavailable || latestOperation?.status === 'unknown'
  return (
    <section aria-labelledby={heading} className={className + ' grid gap-4'}>
      <div className="space-y-1">
        <h2 id={heading} className="text-xl font-medium">
          Activity
        </h2>
        <p className="text-body-small text-on-surface-variant">
          Backup and integrity check attempts for this plan. A completed backup does not by itself
          confirm a tested restore.
        </p>
      </div>
      {stateUnavailable && (
        <p role="status" className="text-body-small text-on-surface-variant">
          {jobs.length || latestOperation
            ? 'Activity could not be refreshed. Showing last known information; the current status is not confirmed.'
            : 'Activity could not be refreshed. No last known history is available yet.'}{' '}
          Backup will check again automatically.
        </p>
      )}
      {latestOperation && (
        <div role="group" aria-label="Latest reported operation">
          <LatestOperation operation={latestOperation} />
        </div>
      )}
      {(jobs.length > 0 || !stateUnavailable) && (
        <div className="space-y-2">
          <h3 id={history} className="text-title-small">
            Recorded history
          </h3>
          {jobs.length === 0 && !stateUnavailable && (
            <p className="text-body-small text-on-surface-variant">
              No recorded attempts for this plan yet. Manual and scheduled backups and integrity
              checks appear here after they are reported.
            </p>
          )}
          {jobs.length > 0 && (
            <ul aria-labelledby={history} className="divide-y divide-outline-variant">
              {jobs.map((job) => (
                <OperationHistoryRow
                  key={job.time}
                  trailing={
                    <span className="capitalize">
                      {runningUnconfirmed && job.status === 'running'
                        ? 'Last reported: running'
                        : job.status}
                    </span>
                  }
                  detail={
                    <div className="space-y-1">
                      <p className="text-body-small text-on-surface-variant">
                        {stateUnavailable || (runningUnconfirmed && job.status === 'running')
                          ? 'Last reported status. '
                          : ''}
                        {runningUnconfirmed && job.status === 'running'
                          ? 'The operation had not finished at the last report.'
                          : explanation(job.status)}
                      </p>
                      {job.error && (
                        <p className="text-error first-letter:uppercase">{job.error}</p>
                      )}
                    </div>
                  }
                >
                  {job.kind === 'check'
                    ? 'Integrity check'
                    : job.scheduled
                      ? 'Scheduled backup'
                      : 'Backup'}
                  {' · '}
                  <time dateTime={job.time}>{new Date(job.time).toLocaleString()}</time>
                </OperationHistoryRow>
              ))}
            </ul>
          )}
        </div>
      )}
      {jobs[0]?.status === 'failed' && !jobs[0].error && (
        <p role="status" className="text-error">
          Check that the source is available and the repository has free space before retrying.
        </p>
      )}
    </section>
  )
}

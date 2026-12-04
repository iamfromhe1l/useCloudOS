import { OperationHistoryRow } from '@usecloud/ui'

import type { Job, OperationSummary } from '@/shared/api'

import { LatestOperation } from './LatestOperation'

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
  return (
    <section className={className + ' grid gap-4'}>
      <h2 className="text-xl font-medium">Activity</h2>
      <LatestOperation operation={latestOperation} />
      {jobs.length === 0 && <p>Operations will appear here after you run them.</p>}
      <ul className="divide-y divide-outline-variant">
        {jobs.map((job) => (
          <OperationHistoryRow
            key={job.time}
            trailing={
              <span className="capitalize">
                {stateUnavailable && job.status === 'running'
                  ? 'Last reported: running'
                  : job.status}
              </span>
            }
            detail={
              job.error ? (
                <p className="text-error first-letter:uppercase">{job.error}</p>
              ) : undefined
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
      {jobs[0]?.status === 'failed' && !jobs[0].error && (
        <p role="status" className="text-error">
          Check that the source is available and the repository has free space before retrying.
        </p>
      )}
    </section>
  )
}

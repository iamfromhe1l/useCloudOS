import { Button, OperationHistoryRow } from '@usecloud/ui'
import { useId, useRef, useState } from 'react'

import type { Job, OperationSummary } from '@/shared/api'

import { activityHistory, defaultReview, kinds, outcomes } from './activityHistory'
import { LatestOperation } from './LatestOperation'
import styles from './Workspace.module.css'

function explanation(status: Job['status'] | 'unknown') {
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
  const [review, setReview] = useState(defaultReview)
  const results = useRef<HTMLParagraphElement>(null)
  const firstFilter = useRef<HTMLSelectElement>(null)
  const { rows, count, page, pages } = activityHistory(
    jobs,
    review,
    stateUnavailable ? undefined : latestOperation,
  )
  function change(field: 'kind' | 'outcome' | 'order', value: string) {
    setReview({ ...review, [field]: value, page: 0 })
  }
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
      {!stateUnavailable && !latestOperation && jobs[0]?.status === 'running' && (
        <p role="status" className="text-body-small text-on-surface-variant">
          The last record says running. This service has not confirmed a current operation.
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
            <>
              <div
                role="group"
                aria-label="Review history"
                className="flex flex-wrap items-end gap-3"
              >
                {(['kind', 'outcome', 'order'] as const).map((field) => (
                  <label key={field} className="grid min-w-0 flex-[1_1_11rem] gap-1 text-sm">
                    {{ kind: 'Operation', outcome: 'Outcome', order: 'Order' }[field]}
                    <select
                      ref={field === 'kind' ? firstFilter : undefined}
                      className={styles.planSelect}
                      value={review[field]}
                      onChange={(event) => change(field, event.target.value)}
                    >
                      {field !== 'order' && (
                        <option value="">
                          {field === 'kind' ? 'All operations' : 'All outcomes'}
                        </option>
                      )}
                      {Object.entries(
                        field === 'kind'
                          ? kinds
                          : field === 'outcome'
                            ? outcomes
                            : { newest: 'Newest first', oldest: 'Oldest first' },
                      ).map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                <Button
                  onClick={() => {
                    setReview(defaultReview)
                    firstFilter.current?.focus()
                  }}
                >
                  Reset filters
                </Button>
              </div>
              <p
                ref={results}
                tabIndex={-1}
                role="status"
                className="text-sm text-on-surface-variant"
              >
                {stateUnavailable ? 'Last known history: ' : ''}
                {count === 0
                  ? 'No matching records. Try other filters.'
                  : `${count} of ${jobs.length} records · Page ${page + 1} of ${pages}`}
              </p>
              {pages > 1 && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={page === 0}
                    onClick={() => {
                      setReview({ ...review, page: page - 1 })
                      results.current?.focus()
                    }}
                  >
                    Previous page
                  </Button>
                  <Button
                    disabled={page + 1 === pages}
                    onClick={() => {
                      setReview({ ...review, page: page + 1 })
                      results.current?.focus()
                    }}
                  >
                    Next page
                  </Button>
                </div>
              )}
              {count > 0 && (
                <ul aria-labelledby={history} className="divide-y divide-outline-variant">
                  {rows.map(({ job, index, kind, outcome, unconfirmed }) => (
                    <OperationHistoryRow
                      key={index}
                      trailing={
                        <span className="capitalize">
                          {unconfirmed ? 'Last reported: running' : outcome}
                        </span>
                      }
                      detail={
                        <div className="space-y-1">
                          <p className="text-body-small text-on-surface-variant">
                            {stateUnavailable || unconfirmed ? 'Last reported status. ' : ''}
                            {unconfirmed
                              ? 'The operation had not finished at the last report.'
                              : explanation(outcome)}
                          </p>
                          {job.error && (
                            <p className="text-error first-letter:uppercase">{job.error}</p>
                          )}
                        </div>
                      }
                    >
                      {kinds[kind]}
                      {' · '}
                      <time dateTime={job.time}>{new Date(job.time).toLocaleString()}</time>
                    </OperationHistoryRow>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}
      {rows.some(({ index, job }) => index === 0 && job.status === 'failed' && !job.error) &&
        !stateUnavailable && (
          <p role="status" className="text-error">
            Check that the source is available and the repository has free space before retrying.
          </p>
        )}
    </section>
  )
}

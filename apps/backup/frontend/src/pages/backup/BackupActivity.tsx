import { Button, Icon, OperationHistoryRow, StatusChip } from '@usecloud/ui'
import { useId, useRef, useState } from 'react'

import type { Job, OperationSummary } from '@/shared/api'

import { activityHistory, defaultReview, kinds, outcomes } from './activityHistory'
import { LatestOperation } from './LatestOperation'
import styles from './Workspace.module.css'

const choices: Record<'kind' | 'outcome' | 'order', Record<string, string>> = {
  kind: { '': 'All operations', ...kinds },
  outcome: { '': 'All outcomes', ...outcomes },
  order: { newest: 'Newest first', oldest: 'Oldest first' },
}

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
        <h2 id={heading} className="text-headline-small font-semibold">
          Activity
        </h2>
        <p className="text-body-small text-on-surface-variant">
          A completed backup does not by itself confirm a tested restore.
        </p>
      </div>
      {stateUnavailable && (
        <p
          role="status"
          className="rounded-shape-medium bg-warning-container p-3 text-sm text-on-warning-container"
        >
          {jobs.length || latestOperation
            ? 'Activity could not be refreshed. Showing last known information. Current status unknown.'
            : 'Activity could not be refreshed. No last known history is available yet.'}{' '}
          Backup will check again automatically.
        </p>
      )}
      {!stateUnavailable && !latestOperation && jobs[0]?.status === 'running' && (
        <p
          role="status"
          className="rounded-shape-medium bg-warning-container p-3 text-sm text-on-warning-container"
        >
          The last record says running. This service has not confirmed a current operation.
        </p>
      )}
      {latestOperation && (
        <div role="group" aria-label="Latest reported operation">
          <LatestOperation operation={latestOperation} stale={stateUnavailable} />
        </div>
      )}
      {(jobs.length > 0 || !stateUnavailable) && (
        <div className="space-y-2">
          <h3 id={history} className="text-lg font-semibold">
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
                className="flex flex-wrap items-end gap-2"
              >
                {(['kind', 'outcome', 'order'] as const).map((field) => (
                  <label
                    key={field}
                    className="grid min-w-0 flex-[1_1_17rem] gap-1 text-label-medium text-on-surface-variant"
                  >
                    {{ kind: 'Operation', outcome: 'Outcome', order: 'Order' }[field]}
                    <span className="relative grid min-w-0 rounded-shape-control focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus-ring">
                      {/* Native selects clip long values. Keep native input and let its label wrap. */}
                      <span
                        aria-hidden="true"
                        className={`${styles.planSelect} flex flex-wrap items-center justify-between gap-x-1 [overflow-wrap:anywhere]`}
                      >
                        <span>{choices[field][review[field]]}</span>
                        <Icon name="chevronRight" className="size-4 rotate-90" />
                      </span>
                      <select
                        ref={field === 'kind' ? firstFilter : undefined}
                        className="absolute inset-0 size-full cursor-pointer opacity-0"
                        value={review[field]}
                        onChange={(event) => change(field, event.target.value)}
                      >
                        {Object.entries(choices[field]).map(([key, label]) => (
                          <option key={key} value={key}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </span>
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
                <ul aria-labelledby={history} className="grid min-w-0 gap-1">
                  {rows.map(({ job, index, kind, outcome, unconfirmed }) => (
                    <OperationHistoryRow
                      key={index}
                      className="items-center gap-y-1 rounded-shape-control bg-surface-container px-3 first:rounded-t-shape-large last:rounded-b-shape-large"
                      trailing={
                        <StatusChip
                          className="capitalize"
                          tone={
                            unconfirmed || stateUnavailable
                              ? 'neutral'
                              : outcome === 'failed'
                                ? 'error'
                                : outcome === 'interrupted'
                                  ? 'warning'
                                  : outcome === 'running'
                                    ? 'info'
                                    : outcome === 'succeeded'
                                      ? 'success'
                                      : 'neutral'
                          }
                        >
                          {unconfirmed ? 'Last reported: running' : outcome}
                        </StatusChip>
                      }
                      detail={
                        <div className="text-body-small text-on-surface-variant">
                          {stateUnavailable && <span>Last reported status. </span>}
                          {job.error ? (
                            <span className="text-error">{job.error}</span>
                          ) : (
                            <span>
                              {unconfirmed
                                ? 'The operation had not finished at the last report.'
                                : explanation(outcome)}
                            </span>
                          )}
                        </div>
                      }
                    >
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="flex flex-wrap items-center gap-2 font-semibold">
                          <Icon
                            name={
                              kind === 'check' ? 'storage' : kind === 'unknown' ? 'info' : 'backup'
                            }
                            className="size-5 shrink-0 text-on-surface-variant"
                          />
                          <span>{kinds[kind]}</span>
                        </span>
                        <time className="text-sm text-on-surface-variant" dateTime={job.time}>
                          {new Date(job.time).toLocaleString()}
                        </time>
                      </div>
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

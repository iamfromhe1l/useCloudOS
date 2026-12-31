import { Button, Field, Icon, OperationHistoryRow, StatusChip } from '@usecloud/ui'
import { useId, useRef, useState } from 'react'

import type { Job, OperationSummary } from '@/shared/api'

import { activityHistory, defaultReview, icons, kinds, outcomes } from './activityHistory'
import { LatestOperation } from './LatestOperation'

const notice =
  'rounded-shape-medium bg-warning-container p-3 text-body-small text-on-warning-container'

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
      <div className="grid gap-1 rounded-shape-large bg-secondary-container p-4 text-on-secondary-container">
        <h2 id={heading} className="text-display-small font-semibold">
          Activity
        </h2>
        <p className="text-body-small">
          A completed backup does not by itself confirm a tested restore.
        </p>
      </div>
      {stateUnavailable && (
        <p role="status" className={notice}>
          {jobs.length || latestOperation
            ? 'Activity could not be refreshed. Showing last known information. Current status unknown.'
            : 'Activity could not be refreshed. No last known history is available yet.'}{' '}
          Backup will check again automatically.
        </p>
      )}
      {!stateUnavailable && !latestOperation && jobs[0]?.status === 'running' && (
        <p role="status" className={notice}>
          The last record says running. This service has not confirmed a current operation.
        </p>
      )}
      {latestOperation && (
        <div role="group" aria-label="Latest reported operation">
          <LatestOperation operation={latestOperation} stale={stateUnavailable} />
        </div>
      )}
      {(jobs.length > 0 || !stateUnavailable) && (
        <div className="@container space-y-2">
          <h3 id={history} className="text-title-medium font-semibold">
            Recorded history
          </h3>
          {jobs.length === 0 && !stateUnavailable && (
            <p className="rounded-shape-large bg-surface-container p-4 text-body-medium">
              No recorded attempts for this plan yet.
            </p>
          )}
          {jobs.length > 0 && (
            <>
              <div
                role="group"
                aria-label="Review history"
                className="flex flex-wrap items-end gap-2 rounded-shape-large bg-surface-container p-1 @min-[22rem]:p-3"
              >
                {(['kind', 'outcome', 'order'] as const).map((field) => (
                  <div key={field} className="min-w-0 flex-[1_1_14rem]">
                    <Field label={{ kind: 'Operation', outcome: 'Outcome', order: 'Order' }[field]}>
                      {(control) => (
                        <span className="relative grid min-w-0 rounded-shape-control focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus-ring">
                          {/* The visible value wraps at high zoom. The native select owns focus and input. */}
                          <span
                            aria-hidden="true"
                            className="flex min-h-12 flex-wrap items-center justify-between gap-x-1 rounded-shape-control bg-surface-container-high px-2 py-2 text-body-medium [overflow-wrap:anywhere] text-on-surface @min-[22rem]:px-3"
                          >
                            <span>{choices[field][review[field]]}</span>
                            <Icon name="chevronRight" className="size-4 rotate-90" />
                          </span>
                          <select
                            {...control}
                            className="absolute inset-0 size-full cursor-pointer opacity-0"
                            ref={field === 'kind' ? firstFilter : undefined}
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
                      )}
                    </Field>
                  </div>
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
                className="text-body-small text-on-surface-variant"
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
                      className="items-center gap-y-1 rounded-shape-row bg-surface-container px-4 py-3 first:rounded-t-shape-large last:rounded-b-shape-large"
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
                            name={icons[kind]}
                            className="size-5 shrink-0 text-on-surface-variant"
                          />
                          <span>
                            {kinds[kind]}
                            {kind === 'subset' && job.part && ` · Group ${job.part} of 8`}
                          </span>
                        </span>
                        <time
                          className="text-body-small text-on-surface-variant"
                          dateTime={job.time}
                        >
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

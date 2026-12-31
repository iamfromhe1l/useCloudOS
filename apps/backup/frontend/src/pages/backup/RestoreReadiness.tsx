import { Button, Icon, Skeleton, StatusChip } from '@usecloud/ui'
import { useEffect, useState } from 'react'

import { BackupResponseError, type PlanList, type PlanSummary, request } from '@/shared/api'

import { confirmedTrialResult, trialDate, trialEvidence, trialOutcome } from './BackupTrialRestore'
import { SourceComparison } from './PlanSourceReview'
import { planLabel } from './planSources'
import { protection, validCatalog } from './protection'
import { useReadinessFocus } from './useBackupFocus'
import styles from './Workspace.module.css'

function LocalTime({ value }: { value: string }) {
  if (!trialDate(value)) return <>Timestamp unavailable</>
  return <time dateTime={value}>{new Date(value).toLocaleString()}</time>
}

export function RestoreReadiness({
  openPlan,
  onCatalog,
  onDenied,
}: {
  openPlan: (id: string, version?: PlanSummary) => void
  onDenied: (message: string) => void
  onCatalog: (catalog: PlanList, hadFocus: boolean) => void
}) {
  const [catalog, setCatalog] = useState<PlanList>()
  const [attention, setAttention] = useState(false)
  const [error, setError] = useState('')
  const { panel, heading, capture } = useReadinessFocus(catalog, error)
  useEffect(() => {
    const controller = new AbortController()
    let timer: number
    async function refresh() {
      try {
        const next = await request<PlanList>(
          'state?plans=1',
          undefined,
          AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
        )
        if (!validCatalog(next)) throw Error('Invalid plan list.')
        if (!controller.signal.aborted) {
          onCatalog(next, capture())
          setCatalog(next)
          setError('')
        }
      } catch (failure) {
        if (!controller.signal.aborted) {
          if (failure instanceof BackupResponseError && [401, 403].includes(failure.status))
            return onDenied('Access to Backup status was denied.')
          capture()
          setError((failure as Error).message || 'Plan history unavailable.')
        }
      }
      if (!controller.signal.aborted) timer = window.setTimeout(refresh, 3000)
    }
    void refresh()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [capture, onCatalog, onDenied])

  const plans = catalog?.plans ?? []
  const rows = plans.map((plan) => ({ plan, ...protection(plan) }))
  const needs = rows.filter((row) => row.issues.length > 0)
  return (
    <section ref={panel} className="grid gap-3" aria-label="Restore readiness">
      <h2 ref={heading} tabIndex={-1} className={styles.sectionTitle}>
        <Icon name="restartAlt" className="size-7 shrink-0 text-primary" />
        Restore readiness
      </h2>
      <p className="text-body-small text-on-surface-variant">
        Saved history only. Trials apply to one version on this server. Drive availability is not
        checked here.
      </p>
      {error && (
        <p role="alert" className="text-error">
          {error} The displayed results may be out of date.
        </p>
      )}
      {!catalog && !error && <Skeleton className="h-40 w-full" />}
      {catalog && !error && (
        <div className="flex flex-wrap items-center gap-2 rounded-shape-large bg-secondary-container p-3 text-on-secondary-container">
          <div className="min-w-0 grow wrap-anywhere">
            <p className="text-title-large font-semibold">
              {rows.filter((r) => r.saved).length} of {rows.length} plans with a copy
            </p>
            <p className="text-body-medium">
              Latest copies with a passed trial · {rows.filter((r) => r.verified).length}
            </p>
          </div>
          <Button
            tone={attention ? 'primary' : 'neutral'}
            aria-pressed={attention}
            onClick={() => setAttention(!attention)}
          >
            Needs review ({needs.length})
          </Button>
        </div>
      )}
      {attention && !error && catalog && !needs.length && (
        <p role="status">No plans match. Clear the filter to see all plans.</p>
      )}
      {(attention && !error ? needs : rows).map(
        ({ plan, saved, matched, verified, issues, skipped, scheduleUnknown, manual }) => (
          <section
            className={styles.panel + ' grid gap-3'}
            key={plan.id}
            aria-label={planLabel(plan, plans)}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              {error && <StatusChip tone="warning">Last known</StatusChip>}
              <h3 className="min-w-0 text-title-medium font-semibold [overflow-wrap:anywhere]">
                {planLabel(plan, plans)}
              </h3>
              <Button
                tone="tonal"
                disabled={Boolean(error)}
                onClick={() => openPlan(plan.id)}
                aria-label={`Open ${planLabel(plan, plans)}`}
              >
                Open plan
              </Button>
            </div>
            {!error && (
              <div className="flex flex-wrap items-center gap-2 text-body-small wrap-anywhere">
                {issues.map((issue) => (
                  <StatusChip key={issue} tone="warning">
                    {issue}
                  </StatusChip>
                ))}
                {verified && <StatusChip tone="neutral">Latest copy · Trial passed</StatusChip>}
              </div>
            )}
            <SourceComparison plan={plan} plans={plans} stale={Boolean(error)} />
            <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-2 [overflow-wrap:anywhere]">
              <div className="rounded-shape-large bg-secondary-container p-3 text-on-secondary-container">
                <dt className="mb-2 text-label-medium">Last successful backup</dt>
                <dd className="grid justify-items-start gap-2 text-title-medium font-semibold">
                  {saved ? (
                    <LocalTime value={saved.time} />
                  ) : plan.latestBackup ? (
                    'Unconfirmed'
                  ) : (
                    'None yet'
                  )}
                  {saved && !error && (
                    <details className="max-w-full min-w-0 text-body-small font-normal">
                      <summary className="cursor-pointer py-2 font-medium">Version details</summary>
                      <code className="break-all">{saved.snapshot}</code>
                      {matched && matched !== plan.latestTrial && (
                        <p>
                          Trial · <LocalTime value={matched.time} /> ·{' '}
                          {matched.status === 'succeeded'
                            ? trialEvidence(verified ? matched.result : undefined)
                            : trialOutcome[matched.status]}
                        </p>
                      )}
                      <Button
                        tone="tonal"
                        disabled={!!error}
                        onClick={() => openPlan(plan.id, plan)}
                      >
                        Review version
                      </Button>
                    </details>
                  )}
                  {plan.protection?.driveFailureAt && (
                    <p className="text-body-small">
                      Drive error · <LocalTime value={plan.protection.driveFailureAt} />
                    </p>
                  )}
                </dd>
              </div>
              <div className="rounded-shape-row bg-surface-container-high p-3">
                <dt className="mb-2 text-label-medium text-on-surface-variant">
                  Latest trial restore
                </dt>
                <dd className="grid justify-items-start gap-2 font-medium">
                  {plan.latestTrial ? (
                    <>
                      <StatusChip
                        tone={
                          error
                            ? 'neutral'
                            : plan.latestTrial.status === 'failed' ||
                                plan.latestTrial.status === 'interrupted'
                              ? 'error'
                              : plan.latestTrial.status === 'running'
                                ? 'info'
                                : 'neutral'
                        }
                      >
                        {plan.latestTrial.status === 'succeeded'
                          ? trialEvidence(
                              plan.latestTrial.snapshot === saved?.snapshot && !verified
                                ? undefined
                                : confirmedTrialResult(plan.latestTrial),
                            )
                          : trialOutcome[plan.latestTrial.status]}
                      </StatusChip>
                      {trialDate(plan.latestTrial.time) ? (
                        <LocalTime value={plan.latestTrial.time} />
                      ) : (
                        'Timestamp unavailable'
                      )}
                      {plan.latestTrial.snapshot !== plan.latestBackup?.snapshot && (
                        <StatusChip tone="warning">
                          Different version from the latest backup.
                        </StatusChip>
                      )}
                    </>
                  ) : (
                    'Never tested'
                  )}
                </dd>
              </div>
              <div className="rounded-shape-row bg-surface-container-high p-3">
                <dt className="mb-2 text-label-medium text-on-surface-variant">
                  Next scheduled backup
                </dt>
                <dd className="grid justify-items-start gap-2 font-medium">
                  {manual ? (
                    'Manual only'
                  ) : plan.schedule?.paused ? (
                    'Paused'
                  ) : scheduleUnknown ? (
                    'Unknown'
                  ) : plan.schedule ? (
                    <LocalTime value={plan.schedule.next} />
                  ) : (
                    'Manual only'
                  )}
                  {skipped && (
                    <p className="text-body-small">
                      Skipped · <LocalTime value={skipped} />
                    </p>
                  )}
                </dd>
              </div>
            </dl>
          </section>
        ),
      )}
    </section>
  )
}

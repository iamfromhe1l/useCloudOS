import { Button, Icon, Skeleton, StatusChip } from '@usecloud/ui'
import { useEffect, useState } from 'react'

import { type PlanList, request } from '@/shared/api'

import { confirmedTrialResult, trialDate, trialEvidence, trialOutcome } from './BackupTrialRestore'
import { SourceComparison } from './PlanSourceReview'
import { planLabel } from './planSources'
import styles from './Workspace.module.css'

function LocalTime({ value }: { value: string }) {
  return <time dateTime={value}>{new Date(value).toLocaleString()}</time>
}

export function RestoreReadiness({
  openPlan,
  onCatalog,
}: {
  openPlan: (id: string) => void
  onCatalog: (catalog: PlanList) => void
}) {
  const [catalog, setCatalog] = useState<PlanList>()
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    let timer: number
    async function refresh() {
      try {
        const next = await request<PlanList>('state?plans=1', undefined, controller.signal)
        if (!controller.signal.aborted) {
          onCatalog(next)
          setCatalog(next)
          setError('')
        }
      } catch (failure) {
        if (!controller.signal.aborted) setError((failure as Error).message)
      }
      if (!controller.signal.aborted) timer = window.setTimeout(refresh, 3000)
    }
    void refresh()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [onCatalog])

  return (
    <section className="grid gap-3" aria-label="Restore readiness">
      <h2 className={styles.sectionTitle}>
        <Icon name="restartAlt" className="size-7 shrink-0 text-primary" />
        Restore readiness
      </h2>
      <p className="text-body-small text-on-surface-variant">
        Trials apply to the tested version on this server. Open a plan for repository details.
      </p>
      {error && (
        <p role="alert" className="text-error">
          {error} The displayed results may be out of date.
        </p>
      )}
      {!catalog && !error && <Skeleton className="h-40 w-full" />}
      {catalog?.plans.map((plan) => (
        <section
          className={styles.panel + ' grid gap-3'}
          key={plan.id}
          aria-label={planLabel(plan, catalog.plans)}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            {error && <StatusChip tone="warning">Last known</StatusChip>}
            <h3 className="min-w-0 text-title-medium font-semibold [overflow-wrap:anywhere]">
              {planLabel(plan, catalog.plans)}
            </h3>
            <Button
              tone="neutral"
              disabled={Boolean(error)}
              onClick={() => openPlan(plan.id)}
              aria-label={`Open ${planLabel(plan, catalog.plans)}`}
            >
              Open plan
            </Button>
          </div>
          <SourceComparison plan={plan} plans={catalog.plans} stale={Boolean(error)} />
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-2 [overflow-wrap:anywhere]">
            <div className="rounded-shape-large bg-secondary-container p-4 text-on-secondary-container">
              <dt className="mb-2 text-label-medium">Last successful backup</dt>
              <dd className="grid justify-items-start gap-2 text-title-large font-semibold">
                {plan.latestBackup ? <LocalTime value={plan.latestBackup.time} /> : 'None yet'}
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
                        ? trialEvidence(confirmedTrialResult(plan.latestTrial))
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
                {plan.schedule?.paused ? (
                  'Paused'
                ) : plan.schedule ? (
                  <LocalTime value={plan.schedule.next} />
                ) : (
                  'Manual only'
                )}
              </dd>
            </div>
          </dl>
        </section>
      ))}
    </section>
  )
}

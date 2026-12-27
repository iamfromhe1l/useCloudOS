import { Button, Skeleton } from '@usecloud/ui'
import { useEffect, useState } from 'react'

import { type PlanList, request } from '@/shared/api'

import { trialEvidence, trialOutcome } from './BackupTrialRestore'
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
    <section className="grid gap-4" aria-label="Restore readiness">
      <h2 className="text-xl font-medium">Restore readiness</h2>
      <p>
        Trial results apply to the tested version on this server. Compare Shared paths here. Open a
        plan to review its repository.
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
            <h3 className="min-w-0 font-medium break-all">{planLabel(plan, catalog.plans)}</h3>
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
          <dl className={styles.facts}>
            <div>
              <dt className="font-medium">Last successful backup</dt>
              <dd>
                {plan.latestBackup ? <LocalTime value={plan.latestBackup.time} /> : 'None yet'}
              </dd>
            </div>
            <div>
              <dt className="font-medium">Latest trial restore</dt>
              <dd>
                {plan.latestTrial ? (
                  <>
                    {plan.latestTrial.status === 'succeeded'
                      ? trialEvidence(plan.latestTrial.result)
                      : trialOutcome[plan.latestTrial.status]}{' '}
                    · <LocalTime value={plan.latestTrial.time} />
                    {plan.latestTrial.snapshot !== plan.latestBackup?.snapshot && (
                      <p>Different version from the latest backup.</p>
                    )}
                  </>
                ) : (
                  'Never tested'
                )}
              </dd>
            </div>
            <div>
              <dt className="font-medium">Next scheduled backup</dt>
              <dd>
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

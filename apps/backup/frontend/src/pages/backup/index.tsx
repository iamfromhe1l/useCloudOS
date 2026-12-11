import { Button, Skeleton } from '@usecloud/ui'
import { useEffect, useState } from 'react'

import { type PlanList, type PlanSummary, request } from '@/shared/api'

import { BackupPlan } from './BackupPlan'
import { BackupSetup } from './BackupSetup'
import { RestoreReadiness } from './RestoreReadiness'
import styles from './Workspace.module.css'

export function BackupPage() {
  const [catalog, setCatalog] = useState<PlanList>()
  const [planId, setPlanId] = useState('')
  const [readiness, setReadiness] = useState(false)
  const [creating, setCreating] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function loadPlans() {
    setError('')
    try {
      const next = await request<PlanList>('state?plans=1')
      setCatalog(next)
      setPlanId((current) =>
        next.plans.some((plan) => plan.id === current) ? current : (next.plans[0]?.id ?? ''),
      )
    } catch (failure) {
      setError((failure as Error).message)
    }
  }

  useEffect(() => {
    void loadPlans()
  }, [])

  async function savePlan(plan: Record<string, string>) {
    if (!catalog) return
    setPending(true)
    setError('')
    try {
      const added = await request<PlanSummary>('plan?create=1', plan)
      setCatalog({
        ...catalog,
        plans: [...catalog.plans, { ...added, name: added.name || added.source }],
      })
      setPlanId(added.id)
      setCreating(false)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setPending(false)
    }
  }

  const showSetup = catalog && (creating || catalog.plans.length === 0)
  return (
    <div className={styles.workspace}>
      <div className={styles.body}>
        {error && (
          <p role="alert" className="text-error">
            {error}
          </p>
        )}
        {!catalog &&
          (error ? (
            <div>
              <Button onClick={() => void loadPlans()}>Retry</Button>
            </div>
          ) : (
            <Skeleton className="h-48 w-full rounded-2xl" />
          ))}
        {catalog && catalog.plans.length > 0 && (
          <div className={styles.planPicker}>
            <label className={styles.planLabel}>
              <span className="text-label-medium text-on-surface-variant">Backup plan</span>
              <select
                className={styles.planSelect}
                value={planId}
                onChange={(event) => {
                  setPlanId(event.target.value)
                  setReadiness(false)
                  setCreating(false)
                  setError('')
                }}
                disabled={pending}
              >
                {catalog.plans.map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {catalog.plans.some((other) => other.id !== plan.id && other.name === plan.name)
                      ? `${plan.name} · ${plan.id.slice(0, 6)}`
                      : plan.name}
                  </option>
                ))}
              </select>
            </label>
            <Button
              tone={readiness ? 'primary' : 'quiet'}
              disabled={pending}
              aria-pressed={readiness}
              onClick={() => {
                setCreating(false)
                setReadiness(!readiness)
              }}
            >
              Restore readiness
            </Button>
            <Button
              tone="neutral"
              disabled={pending}
              onClick={() => {
                setReadiness(false)
                setCreating(!creating)
                setError('')
              }}
            >
              {creating ? 'Cancel new plan' : 'Add plan'}
            </Button>
          </div>
        )}
        {showSetup && (
          <BackupSetup
            className={styles.panel!}
            pending={pending}
            mediaConfigured={catalog.mediaConfigured}
            onSave={(plan) => void savePlan(plan)}
          />
        )}
        {readiness && (
          <RestoreReadiness
            openPlan={(id) => {
              setPlanId(id)
              setReadiness(false)
            }}
          />
        )}
        {!readiness && !showSetup && planId && (
          <BackupPlan key={planId} planId={planId} reloadPlans={loadPlans} />
        )}
      </div>
    </div>
  )
}

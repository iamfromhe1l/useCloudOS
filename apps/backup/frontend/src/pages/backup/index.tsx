import { AppLayout, Button, Skeleton } from '@usecloud/ui'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

import { CopySession } from '@/features/restore-copy'
import { type PlanList, type PlanSummary, request } from '@/shared/api'

import { BackupPlan } from './BackupPlan'
import { BackupSetup } from './BackupSetup'
import { planLabel } from './planSources'
import { RestoreReadiness } from './RestoreReadiness'
import styles from './Workspace.module.css'

export function BackupPage() {
  return (
    <CopySession>
      <Workspace />
    </CopySession>
  )
}
function Workspace() {
  const [catalog, setCatalog] = useState<PlanList>()
  const [planId, setPlanId] = useState('')
  const [readiness, setReadiness] = useState(false)
  const [creating, setCreating] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const planControl = useRef<HTMLSelectElement>(null)
  const readinessControl = useRef<HTMLButtonElement>(null)
  const addControl = useRef<HTMLButtonElement>(null)
  const restoreHeaderFocus = useRef<'plan' | 'readiness' | 'add' | null>(null)
  useLayoutEffect(() => {
    const target = restoreHeaderFocus.current
    restoreHeaderFocus.current = null
    if (target === 'plan') planControl.current?.focus()
    if (target === 'readiness') readinessControl.current?.focus()
    if (target === 'add') addControl.current?.focus()
  }, [planId, readiness, creating])

  const acceptCatalog = useCallback((next: PlanList) => {
    setCatalog(next)
    setPlanId((current) =>
      next.plans.some((plan) => plan.id === current) ? current : (next.plans[0]?.id ?? ''),
    )
    if (!next.plans.length) setReadiness(false)
  }, [])

  const loadPlans = useCallback(async () => {
    setError('')
    try {
      acceptCatalog(await request<PlanList>('state?plans=1'))
    } catch (failure) {
      setError((failure as Error).message)
    }
  }, [acceptCatalog])

  useEffect(() => {
    void loadPlans()
  }, [loadPlans])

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

  const selectedPlan = catalog?.plans.find((plan) => plan.id === planId)
  const showSetup = catalog && (creating || catalog.plans.length === 0)
  const header = catalog && catalog.plans.length > 0 && (
    <div className={styles.planPicker}>
      {selectedPlan && !readiness && !creating && (
        <h2 className={styles.planTitle}>{selectedPlan.name}</h2>
      )}
      <label className={styles.planLabel}>
        <span className="text-label-medium text-on-surface-variant">Backup plan</span>
        <select
          ref={planControl}
          className={styles.planSelect}
          value={planId}
          onChange={(event) => {
            restoreHeaderFocus.current = 'plan'
            setPlanId(event.target.value)
            setReadiness(false)
            setCreating(false)
            setError('')
          }}
          disabled={pending}
        >
          {catalog.plans.map((plan) => (
            <option key={plan.id} value={plan.id}>
              {planLabel(plan, catalog.plans)}
            </option>
          ))}
        </select>
      </label>
      <Button
        ref={readinessControl}
        tone={readiness ? 'primary' : 'quiet'}
        disabled={pending}
        aria-pressed={readiness}
        onClick={() => {
          restoreHeaderFocus.current = 'readiness'
          setCreating(false)
          setReadiness(!readiness)
        }}
      >
        Restore readiness
      </Button>
      <Button
        ref={addControl}
        tone="neutral"
        disabled={pending}
        onClick={() => {
          restoreHeaderFocus.current = 'add'
          setReadiness(false)
          setCreating(!creating)
          setError('')
        }}
      >
        {creating ? 'Cancel new plan' : 'Add plan'}
      </Button>
    </div>
  )
  if (!readiness && !showSetup && planId) {
    return (
      <BackupPlan
        key={planId}
        planId={planId}
        reloadPlans={loadPlans}
        header={header}
        pageError={error}
      />
    )
  }
  return (
    <AppLayout
      className={styles.workspace}
      bodyLabel="Backup content"
      bodyClassName={styles.body}
      header={header}
    >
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
          <Skeleton className="h-48 w-full rounded-shape-panel" />
        ))}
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
          onCatalog={acceptCatalog}
          openPlan={(id) => {
            restoreHeaderFocus.current = 'plan'
            setError('')
            setPlanId(id)
            setReadiness(false)
          }}
        />
      )}
    </AppLayout>
  )
}

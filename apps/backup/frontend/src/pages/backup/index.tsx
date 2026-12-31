import { AppLayout, Button, Field, Icon, Skeleton } from '@usecloud/ui'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

import { CopySession } from '@/features/restore-copy'
import { BackupResponseError, type PlanList, type PlanSummary, request } from '@/shared/api'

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
  const [review, setReview] = useState<PlanSummary>()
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

  const catalogRead = useRef<AbortController | null>(null)
  const retryControl = useRef<HTMLButtonElement>(null)
  const denyCatalog = useCallback((message: string) => {
    catalogRead.current?.abort()
    setCreating(false)
    setReadiness(false)
    setReview(undefined)
    setPlanId('')
    setCatalog(undefined)
    setError(message)
  }, [])
  const loadPlans = useCallback(async () => {
    catalogRead.current?.abort()
    const controller = new AbortController()
    catalogRead.current = controller
    setError('')
    try {
      const next = await request<PlanList>('state?plans=1', undefined, controller.signal)
      if (!controller.signal.aborted) acceptCatalog(next)
    } catch (failure) {
      if (controller.signal.aborted) return
      if (failure instanceof BackupResponseError && [401, 403].includes(failure.status))
        return denyCatalog(failure.message)
      setError((failure as Error).message)
    }
  }, [acceptCatalog, denyCatalog])

  useEffect(() => {
    void loadPlans()
    return () => catalogRead.current?.abort()
  }, [loadPlans])

  useLayoutEffect(() => {
    if (!catalog && error && document.activeElement === document.body) retryControl.current?.focus()
  }, [catalog, error])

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
      setReview(undefined)
      setPlanId(added.id)
      setCreating(false)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setPending(false)
    }
  }

  const showSetup = catalog && (creating || catalog.plans.length === 0)
  const selectedPlan = catalog?.plans.find((plan) => plan.id === planId)
  const header = catalog && catalog.plans.length > 0 && (
    <div className={styles.planPicker}>
      <div className={styles.planLabel}>
        <Field label="Backup plan">
          {(control) => (
            <>
              {/* Let the entire disambiguated label wrap while the native picker owns input. */}
              <span
                aria-hidden="true"
                className="col-start-1 row-start-2 flex min-h-8 items-center justify-between gap-1 text-on-surface"
              >
                <span className="min-w-0 text-body-medium wrap-anywhere">
                  {selectedPlan && planLabel(selectedPlan, catalog.plans)}
                </span>
                <Icon name="chevronRight" className="size-4 shrink-0 rotate-90" />
              </span>
              <select
                {...control}
                data-field="filled"
                className="uc-field col-start-1 row-start-2 m-0 h-full w-full min-w-0 cursor-pointer opacity-0 disabled:cursor-default"
                ref={planControl}
                value={planId}
                onChange={(event) => {
                  restoreHeaderFocus.current = 'plan'
                  setReview(undefined)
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
            </>
          )}
        </Field>
      </div>
      <Button
        ref={readinessControl}
        aria-label="Restore readiness"
        title="Restore readiness"
        tone={readiness ? 'tonal' : 'quiet'}
        disabled={pending}
        aria-pressed={readiness}
        onClick={() => {
          restoreHeaderFocus.current = 'readiness'
          setCreating(false)
          setReview(undefined)
          setReadiness(!readiness)
        }}
      >
        <Icon name="restartAlt" className="size-5 shrink-0" />
        <span className={styles.actionLabel}>Restore readiness</span>
      </Button>
      <Button
        ref={addControl}
        aria-label={creating ? 'Cancel new plan' : 'Add plan'}
        title={creating ? 'Cancel new plan' : 'Add plan'}
        tone="outlined"
        disabled={pending}
        onClick={() => {
          restoreHeaderFocus.current = 'add'
          setReview(undefined)
          setReadiness(false)
          setCreating(!creating)
          setError('')
        }}
      >
        <Icon name={creating ? 'close' : 'add'} className="size-5 shrink-0" />
        <span className={styles.actionLabel}>{creating ? 'Cancel new plan' : 'Add plan'}</span>
      </Button>
    </div>
  )
  if (!readiness && !showSetup && planId) {
    return (
      <BackupPlan
        key={planId}
        planId={planId}
        review={review?.id === planId ? review : undefined}
        onDenied={denyCatalog}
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
      {catalog && error && (
        <p
          role="alert"
          className="rounded-shape-row bg-error-container p-3 text-body-medium text-on-error-container"
        >
          {error}
        </p>
      )}
      {!catalog &&
        (error ? (
          <section className={styles.catalogState}>
            <Icon name="error" className="size-10 text-error" />
            <h2>Can’t load backup plans</h2>
            <p role="alert">{error}</p>
            <Button
              ref={retryControl}
              tone="primary"
              onClick={() => {
                restoreHeaderFocus.current = 'plan'
                void loadPlans()
              }}
            >
              Retry
            </Button>
          </section>
        ) : (
          <div role="status" className={styles.catalogState}>
            <Icon name="backup" className="size-10 text-primary" />
            Loading backup plans…
            <Skeleton className="h-3 w-full rounded-full" />
          </div>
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
          onDenied={denyCatalog}
          openPlan={(id, version) => {
            setReview(version)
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

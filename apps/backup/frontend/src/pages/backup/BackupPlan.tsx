import { AppLayout, Button } from '@usecloud/ui'
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'

import { type BackupState, planRoute, type PlanSummary, request } from '@/shared/api'

import { BackupActivity } from './BackupActivity'
import { BackupCopyStatus } from './BackupCopyStatus'
import { BackupPlanFeedback } from './BackupPlanFeedback'
import { BackupPlanOverview } from './BackupPlanOverview'
import { BackupRepositorySettings, subsetLabel } from './BackupRepositorySettings'
import { BackupRestore } from './BackupRestore'
import { BackupRetentionSettings } from './BackupRetentionSettings'
import { BackupScheduleSettings } from './BackupScheduleSettings'
import { BackupSectionNavigation, useBackupSectionNavigation } from './BackupSectionNavigation'
import { usePartialCheck } from './usePartialCheck'
import { useReviewVersion } from './useReviewVersion'
import styles from './Workspace.module.css'

type BackupPlanProps = {
  review?: PlanSummary
  planId: string
  reloadPlans: () => Promise<void>
  header?: ReactNode
  pageError?: string
}

export function BackupPlan({ review, planId, reloadPlans, header, pageError }: BackupPlanProps) {
  const [plan, setPlan] = useState<{ state: BackupState; read: number }>()
  const state = plan?.state
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState('')
  const { tab, setTab, openSection, registerButton } = useBackupSectionNavigation()

  const scope = useRef<AbortController | null>(null)
  const nextRead = useRef(0)
  const appliedRead = useRef(0)

  const readPlan = useCallback(
    async (signal: AbortSignal) => {
      const read = ++nextRead.current
      const canApply = () => !signal.aborted && read > appliedRead.current
      try {
        const next = await request<BackupState>(planRoute('state', planId), undefined, signal)
        if (canApply()) {
          appliedRead.current = read
          setPlan({ state: next, read })
          setLoadError('')
        }
        return true
      } catch (failure) {
        if (!canApply()) return false
        appliedRead.current = read
        setLoadError((failure as Error).message || 'Backup state is unavailable.')
        return false
      }
    },
    [planId],
  )

  useEffect(() => {
    const controller = new AbortController()
    scope.current = controller
    let timer: number
    async function poll() {
      await readPlan(controller.signal)
      if (!controller.signal.aborted) timer = window.setTimeout(poll, 1500)
    }
    void poll()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [readPlan])

  async function act(
    route: string,
    body: Record<string, string | number | boolean> = {},
    parameters: Record<string, string> = {},
  ) {
    const signal = scope.current?.signal
    if (!signal || signal.aborted) return false
    setPending(route)
    setError('')
    try {
      await request(planRoute(route, planId, parameters), body)
      if (signal.aborted) return false
      const refreshed = await readPlan(signal)
      if (signal.aborted) return false
      if (route === 'plan' && 'name' in body) await reloadPlans()
      return refreshed
    } catch (failure) {
      if (!signal.aborted) setError((failure as Error).message)
      return false
    } finally {
      if (!signal.aborted) setPending('')
    }
  }

  const jobs = state?.jobs ?? []
  const partial = usePartialCheck(planId, scope, readPlan, setPending, jobs)
  const latestJob = jobs[0]
  const scheduledBackupFailed =
    latestJob?.kind === 'backup' && latestJob.scheduled && latestJob.status === 'failed'
  const operationStatus = state?.latestOperation?.status ?? latestJob?.status
  const running = !loadError && operationStatus === 'running'
  let repositoryBlockedReason = ''
  const stateUnconfirmed = Boolean(loadError) || operationStatus === 'unknown'
  if (stateUnconfirmed) {
    repositoryBlockedReason = 'Wait for Backup to confirm the repository is available.'
  } else if (running) {
    repositoryBlockedReason = 'Wait for the current operation to finish.'
  } else if (pending) {
    repositoryBlockedReason = 'Wait for the current request to finish.'
  }
  const check = jobs.find((job) => job.kind === 'check')
  const blocked = Boolean(repositoryBlockedReason || pageError || loadError)
  const version = useReviewVersion(review, planId, state, blocked, openSection, setError)
  const { selected, setSelected, reviewRestore, snapshots } = version
  const last = snapshots[0]
  const lastAttempt = jobs.find((job) => job.kind === 'backup')

  return (
    <AppLayout
      profile="section-navigation"
      className={styles.workspace}
      bodyClassName={styles.body}
      bodyLabel="Backup content"
      startSidebarLabel="Backup navigation"
      header={header}
      startSidebar={
        state?.source ? (
          <BackupSectionNavigation
            selected={tab}
            context={{ source: state.source, lastKnown: !!loadError }}
            onSelect={setTab}
            registerButton={registerButton}
          />
        ) : undefined
      }
    >
      <BackupPlanFeedback
        pageError={pageError}
        loadError={loadError}
        error={error}
        loading={!state && !loadError}
      />
      {!scheduledBackupFailed &&
        (latestJob?.status === 'failed' || latestJob?.status === 'skipped') &&
        latestJob.error &&
        !(tab === 'Settings' && latestJob.kind === 'check-subset') &&
        tab !== 'Activity' && (
          <p role="alert" className="text-error first-letter:uppercase">
            {latestJob.error}
          </p>
        )}
      {state?.scheduleError && (
        <p role="alert" className="text-error">
          {state.scheduleError}
        </p>
      )}
      {state?.source && (
        <div className={styles.pane}>
          {/* In Activity a legacy running row is historical, not proof of live work. */}
          {running && (tab !== 'Activity' || state.latestOperation?.status === 'running') && (
            <div className={styles.panel + ' flex flex-wrap items-center gap-3'}>
              <BackupCopyStatus
                progress={state.copyProgress}
                checking={jobs[0]?.kind === 'check' || jobs[0]?.kind === 'check-subset'}
              />
              <Button
                className="rounded-shape-control"
                tone="neutral"
                disabled={Boolean(pending)}
                onClick={() => void act('cancel')}
              >
                Cancel
              </Button>
            </div>
          )}
          {tab === 'Overview' && (
            <BackupPlanOverview
              state={state}
              last={last}
              lastAttempt={lastAttempt}
              check={check}
              blocked={Boolean(repositoryBlockedReason)}
              blockedReason={repositoryBlockedReason}
              onBackup={() => void act('backup')}
              onReviewRestore={reviewRestore}
              onActivity={() => openSection('Activity')}
              onOpenSection={openSection}
              stateUnavailable={Boolean(loadError)}
            />
          )}
          {tab === 'Restore' && (
            <BackupRestore
              planId={planId}
              state={state}
              readOrder={{ applied: plan?.read ?? 0, started: () => nextRead.current }}
              stateUnconfirmed={stateUnconfirmed}
              inventoryBlocked={Boolean(pageError)}
              snapshots={snapshots}
              repositoryBlockedReason={repositoryBlockedReason}
              selected={snapshots.some((point) => point.snapshot === selected) ? selected : ''}
              setSelected={setSelected}
              surface={styles.panel!}
            />
          )}
          {tab === 'Activity' && (
            <BackupActivity
              jobs={jobs}
              stateUnavailable={Boolean(loadError)}
              className={styles.panel!}
              latestOperation={
                loadError && state.latestOperation
                  ? { kind: state.latestOperation.kind, status: 'unknown' }
                  : state.latestOperation
              }
            />
          )}
          {tab === 'Settings' && (
            <div className={styles.settings}>
              <BackupScheduleSettings
                schedule={state.schedule}
                stale={Boolean(loadError)}
                name={state.name ?? ''}
                source={state.source}
                manage={(patch) => act('plan', patch, { manage: '1' })}
                pending={Boolean(pending)}
                save={(cadence) => act('plan', { cadence }, { schedule: '1' })}
              />
              <BackupRetentionSettings
                keepLast={state.keepLast ?? 0}
                points={state.retentionPreview ?? []}
                revision={repositoryBlockedReason ? undefined : state.retentionRevision}
                planId={planId}
                pending={Boolean(pending)}
                save={(keepLast) => act('plan', { keepLast }, { retention: '1' })}
              />
              <BackupRepositorySettings
                className={styles.panel!}
                planId={planId}
                external={state.destination === 'media'}
                hasSnapshot={Boolean(last)}
                check={check}
                disabled={!last || Boolean(repositoryBlockedReason)}
                runCheck={() => void act('check')}
                {...partial}
                subset={subsetLabel(state, !!loadError)}
              />
            </div>
          )}
        </div>
      )}
    </AppLayout>
  )
}

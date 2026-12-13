import { Button, Skeleton } from '@usecloud/ui'
import { useCallback, useEffect, useRef, useState } from 'react'

import { type BackupState, planRoute, request } from '@/shared/api'

import { BackupActivity } from './BackupActivity'
import { BackupCopyStatus } from './BackupCopyStatus'
import { BackupFirstSteps } from './BackupFirstSteps'
import { BackupOverview } from './BackupOverview'
import { BackupRepositorySettings } from './BackupRepositorySettings'
import { BackupRestore } from './BackupRestore'
import { BackupRetentionSettings } from './BackupRetentionSettings'
import { BackupScheduleSettings } from './BackupScheduleSettings'

const surface = 'rounded-2xl bg-[var(--uc-surface-container)] p-4 sm:p-6'

type BackupPlanProps = { planId: string; reloadPlans: () => Promise<void> }

export function BackupPlan({ planId, reloadPlans }: BackupPlanProps) {
  const [state, setState] = useState<BackupState>()
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState('')
  const [selected, setSelected] = useState('')
  const [tab, setTab] = useState('Overview')

  const navigation = useRef<HTMLElement>(null)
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
          setState(next)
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
    parameters = {},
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
  const latestJob = jobs[0]
  const scheduledBackupFailed =
    latestJob?.kind === 'backup' && latestJob.scheduled && latestJob.status === 'failed'
  const operationStatus = state?.latestOperation?.status ?? latestJob?.status
  const running = !loadError && operationStatus === 'running'
  let repositoryBlockedReason = ''
  if (loadError || operationStatus === 'unknown') {
    repositoryBlockedReason = 'Wait for Backup to confirm the repository is available.'
  } else if (running) {
    repositoryBlockedReason = 'Wait for the current operation to finish.'
  } else if (pending) {
    repositoryBlockedReason = 'Wait for the current request to finish.'
  }
  const snapshots = jobs.filter((job) => job.snapshot && job.status === 'succeeded')
  const check = jobs.find((job) => job.kind === 'check')
  const last = snapshots[0]
  const lastAttempt = jobs.find((job) => job.kind === 'backup')
  // A confirmed copy is not a tested restore; only a trial that passed for the
  // latest snapshot counts as verified, matching the overview's wording.
  const latestSnapshotTrial = last?.snapshot
    ? state?.trials?.find((trial) => trial.snapshot === last.snapshot)
    : undefined

  return (
    <div className="flex flex-col gap-4">
      {loadError && (
        <p role="alert" className="text-[var(--uc-error)]">
          {loadError}
        </p>
      )}
      {!state && !loadError && <Skeleton className="h-48 w-full rounded-2xl" />}
      {error && (
        <p role="alert" className="text-[var(--uc-error)]">
          {error}
        </p>
      )}
      {!scheduledBackupFailed &&
        (latestJob?.status === 'failed' || latestJob?.status === 'skipped') &&
        latestJob.error &&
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
        <>
          <nav
            ref={navigation}
            className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-2 sm:flex sm:flex-wrap"
            aria-label="Backup sections"
          >
            {['Overview', 'Restore', 'Activity', 'Settings'].map((section) => (
              <Button
                className="rounded-xl"
                key={section}
                data-section={section}
                tone={tab === section ? 'primary' : 'neutral'}
                aria-pressed={tab === section}
                onClick={() => setTab(section)}
              >
                {section}
              </Button>
            ))}
          </nav>
          {running && (
            <div className={surface + ' flex flex-wrap items-center gap-3'}>
              <BackupCopyStatus
                progress={state.copyProgress}
                checking={jobs[0]?.kind === 'check'}
              />
              <Button
                className="rounded-xl"
                tone="neutral"
                disabled={Boolean(pending)}
                onClick={() => void act('cancel')}
              >
                Cancel
              </Button>
            </div>
          )}
          {tab === 'Overview' && (
            <>
              <BackupFirstSteps
                hasBackup={Boolean(last)}
                restoreVerified={latestSnapshotTrial?.status === 'succeeded'}
                schedule={state.schedule}
                stateUnavailable={Boolean(loadError)}
                blockedReason={repositoryBlockedReason}
                scheduleError={state.scheduleError}
                onOpenSection={(section) => {
                  setTab(section)
                  navigation.current
                    ?.querySelector<HTMLButtonElement>(`[data-section="${section}"]`)
                    ?.focus()
                }}
              />
              <BackupOverview
                state={state}
                last={last}
                lastAttempt={lastAttempt}
                check={check}
                blocked={Boolean(repositoryBlockedReason)}
                onBackup={() => void act('backup')}
                stateUnavailable={Boolean(loadError)}
                surface={surface}
              />
            </>
          )}
          {tab === 'Restore' && (
            <BackupRestore
              planId={planId}
              state={state}
              snapshots={snapshots}
              repositoryBlockedReason={repositoryBlockedReason}
              selected={selected}
              setSelected={setSelected}
              surface={surface}
            />
          )}
          {tab === 'Activity' && (
            <BackupActivity
              jobs={jobs}
              stateUnavailable={Boolean(loadError)}
              className={surface}
              latestOperation={
                loadError && state.latestOperation
                  ? { kind: state.latestOperation.kind, status: 'unknown' }
                  : state.latestOperation
              }
            />
          )}
          {tab === 'Settings' && (
            <>
              <BackupScheduleSettings
                schedule={state.schedule}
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
                className={surface}
                planId={planId}
                external={state.destination === 'media'}
                hasSnapshot={Boolean(last)}
                check={check}
                disabled={!last || Boolean(repositoryBlockedReason)}
                runCheck={() => void act('check')}
              />
            </>
          )}
        </>
      )}
    </div>
  )
}

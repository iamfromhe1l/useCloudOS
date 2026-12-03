import { Button, Skeleton } from '@usecloud/ui'
import { useEffect, useState } from 'react'

import { type BackupState, planRoute, request } from '@/shared/api'

import { BackupActivity } from './BackupActivity'
import { BackupCopyStatus } from './BackupCopyStatus'
import { BackupRetentionSettings } from './BackupRetentionSettings'
import { BackupScheduleSettings } from './BackupScheduleSettings'
import { SnapshotBrowser } from './SnapshotBrowser'

const surface = 'rounded-2xl bg-[var(--uc-surface-container)] p-4 sm:p-6'

export function BackupPlan({ planId }: { planId: string }) {
  const [state, setState] = useState<BackupState>()
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState('')
  const [selected, setSelected] = useState('')
  const [tab, setTab] = useState('Overview')

  useEffect(() => {
    let disposed = false
    let timer: number
    async function poll() {
      try {
        const next = await request<BackupState>(planRoute('state', planId))
        if (!disposed) {
          setState(next)
          setLoadError('')
        }
      } catch (failure) {
        if (!disposed) setLoadError((failure as Error).message)
      }
      if (!disposed) timer = window.setTimeout(poll, 1500)
    }
    void poll()
    return () => {
      disposed = true
      window.clearTimeout(timer)
    }
  }, [planId])

  async function act(route: string, body: Record<string, string | number> = {}, parameters = {}) {
    setPending(route)
    setError('')
    try {
      await request(planRoute(route, planId, parameters), body)
      setState(await request<BackupState>(planRoute('state', planId)))
      return true
    } catch (failure) {
      setError((failure as Error).message)
      return false
    } finally {
      setPending('')
    }
  }

  const jobs = state?.jobs ?? []
  const running = jobs[0]?.status === 'running'
  const snapshots = jobs.filter((job) => job.snapshot && job.status === 'succeeded')
  const check = jobs.find((job) => job.kind === 'check')
  const last = snapshots[0]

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
      {(jobs[0]?.status === 'failed' || jobs[0]?.status === 'skipped') &&
        jobs[0].error &&
        tab !== 'Activity' && (
          <p role="alert" className="text-error first-letter:uppercase">
            {jobs[0].error}
          </p>
        )}
      {state?.scheduleError && (
        <p role="alert" className="text-error">
          {state.scheduleError}
        </p>
      )}
      {state?.source && (
        <>
          <nav className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" aria-label="Backup sections">
            {['Overview', 'Restore', 'Activity', 'Settings'].map((section) => (
              <Button
                className="rounded-xl"
                key={section}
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
            <section className={surface + ' grid gap-4'}>
              <h2 className="text-xl font-medium">
                {last ? 'Restore point available' : 'Ready for the first backup'}
              </h2>
              <dl className="grid gap-2">
                <div>
                  <dt className="font-medium">Source</dt>
                  <dd className="break-all">{state.source}</dd>
                </div>
                <div>
                  <dt className="font-medium">Destination</dt>
                  <dd>
                    {state.destination === 'media' ? 'Configured backup drive' : 'App storage'}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium">Last successful backup</dt>
                  <dd>{last ? new Date(last.time).toLocaleString() : 'None yet'}</dd>
                </div>
                <div>
                  <dt className="font-medium">Repository integrity</dt>
                  <dd>{check?.status ?? 'Unchecked'}</dd>
                </div>
              </dl>
              <div>
                <Button
                  tone="primary"
                  className="rounded-xl"
                  disabled={running || Boolean(pending)}
                  onClick={() => void act('backup')}
                >
                  Back up now
                </Button>
              </div>
            </section>
          )}
          {tab === 'Restore' && (
            <section className={surface + ' grid gap-4'}>
              <h2 className="text-xl font-medium">Restore points</h2>
              {!snapshots.length && <p>Run a backup to create your first restore point.</p>}
              {snapshots.length > 0 && (
                <label className="grid gap-2">
                  Backup date
                  <select
                    className="min-w-0 rounded-xl border border-[var(--uc-outline)] bg-[var(--uc-surface)] p-3"
                    value={selected}
                    onChange={(event) => setSelected(event.target.value)}
                  >
                    <option value="">Choose a restore point</option>
                    {snapshots.map((point) => (
                      <option key={point.snapshot} value={point.snapshot}>
                        {new Date(point.time).toLocaleString()}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {selected && (
                <div className="grid gap-3">
                  <p>
                    Download a copy of <strong className="break-all">{state.source}</strong> from
                    the selected date. The source stays in place.
                  </p>
                  {state.sourceKind === 'directory' && !running && (
                    <SnapshotBrowser key={selected} planId={planId} snapshot={selected} />
                  )}
                  {running ? (
                    <p>Wait for the current operation to finish.</p>
                  ) : (
                    <a
                      className="w-fit rounded-xl bg-[var(--uc-primary)] px-4 py-2 text-[var(--uc-on-primary)]"
                      href={
                        '/api/apps/backup/' + planRoute('restore', planId, { snapshot: selected })
                      }
                    >
                      {state.sourceKind === 'directory'
                        ? 'Download folder archive'
                        : 'Download restored file'}
                    </a>
                  )}
                </div>
              )}
            </section>
          )}
          {tab === 'Activity' && <BackupActivity jobs={jobs} className={surface} />}
          {tab === 'Settings' && (
            <BackupScheduleSettings
              schedule={state.schedule}
              pending={Boolean(pending)}
              save={(cadence) => act('plan', { cadence }, { schedule: '1' })}
            />
          )}
          {tab === 'Settings' && (
            <BackupRetentionSettings
              keepLast={state.keepLast ?? 0}
              points={state.retentionPreview ?? []}
              revision={loadError ? undefined : state.retentionRevision}
              planId={planId}
              pending={Boolean(pending)}
              save={(keepLast) => act('plan', { keepLast }, { retention: '1' })}
            />
          )}
          {tab === 'Settings' && (
            <section className={surface + ' grid gap-4'}>
              <h2 className="text-xl font-medium">Local repository</h2>
              <p>
                {state.destination === 'media'
                  ? 'Backup stores encrypted snapshots on the configured drive.'
                  : 'Backup stores encrypted snapshots in its application data directory.'}{' '}
                Keep a separate copy of the repository. Store the recovery password somewhere
                secure.
              </p>
              {last && (
                <a
                  className="w-fit underline"
                  href={'/api/apps/backup/' + planRoute('recovery', planId)}
                >
                  Download recovery password
                </a>
              )}
              <div>
                <Button
                  className="rounded-xl"
                  tone="neutral"
                  disabled={!last || running || Boolean(pending)}
                  onClick={() => void act('check')}
                >
                  Check repository integrity
                </Button>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}

import { Button, Skeleton, Spinner } from '@usecloud/ui'
import { type FormEvent, useEffect, useState } from 'react'

import { type BackupState, request } from '@/shared/api'

const surface = 'rounded-2xl bg-[var(--uc-surface-container)] p-4 sm:p-6'

export function BackupPage() {
  const [state, setState] = useState<BackupState>()
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState('')
  const [source, setSource] = useState('')
  const [selected, setSelected] = useState('')
  const [tab, setTab] = useState('Overview')

  useEffect(() => {
    let disposed = false
    let timer: number
    async function poll() {
      try {
        const next = await request<BackupState>('state')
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
  }, [])

  async function act(route: string, body: Record<string, string> = {}) {
    setPending(route)
    setError('')
    try {
      await request(route, body)
      setState(await request<BackupState>('state'))
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setPending('')
    }
  }

  function createPlan(event: FormEvent) {
    event.preventDefault()
    void act('plan', { source })
  }

  const jobs = state?.jobs ?? []
  const running = jobs[0]?.status === 'running'
  const snapshots = jobs.filter((job) => job.snapshot && job.status === 'succeeded')
  const check = jobs.find((job) => job.kind === 'check')
  const last = snapshots[0]

  return (
    <main className="mx-auto flex h-full max-w-3xl flex-col gap-4 overflow-auto p-4 sm:p-6">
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
      {state && !state.source && (
        <form className={surface + ' grid gap-4'} onSubmit={createPlan}>
          <div>
            <h2 className="text-xl font-medium">Set up Backup</h2>
            <p className="mt-2">
              Protect one file from shared storage in an encrypted local repository.
            </p>
          </div>
          <label className="grid gap-2">
            File path within shared storage
            <input
              className="min-w-0 rounded-xl border border-[var(--uc-outline)] bg-[var(--uc-surface)] p-3"
              value={source}
              onChange={(event) => setSource(event.target.value)}
              placeholder="Documents/report.pdf"
              required
            />
          </label>
          <div>
            <Button tone="primary" className="rounded-xl" disabled={Boolean(pending)}>
              Save backup plan
            </Button>
          </div>
        </form>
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
            <div className={surface + ' flex flex-wrap items-center gap-3'} role="status">
              <Spinner />{' '}
              {jobs[0]?.kind === 'check' ? 'Reading repository data…' : 'Writing encrypted backup…'}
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
                    the selected date. The source file stays in place.
                  </p>
                  {running ? (
                    <p>Wait for the current operation to finish.</p>
                  ) : (
                    <a
                      className="w-fit rounded-xl bg-[var(--uc-primary)] px-4 py-2 text-[var(--uc-on-primary)]"
                      href={
                        '/api/apps/backup/restore?' + new URLSearchParams({ snapshot: selected })
                      }
                    >
                      Download restored file
                    </a>
                  )}
                </div>
              )}
            </section>
          )}
          {tab === 'Activity' && (
            <section className={surface + ' grid gap-4'}>
              <h2 className="text-xl font-medium">Activity</h2>
              {jobs.length === 0 && <p>Operations will appear here after you run them.</p>}
              <ul className="divide-y divide-[var(--uc-outline-variant)]">
                {jobs.map((job) => (
                  <li className="flex flex-wrap justify-between gap-2 py-3" key={job.time}>
                    <span>
                      {job.kind === 'backup' ? 'Backup' : 'Integrity check'} ·{' '}
                      {new Date(job.time).toLocaleString()}
                    </span>
                    <span className="capitalize">{job.status}</span>
                  </li>
                ))}
              </ul>
              {jobs[0]?.status === 'failed' && (
                <p role="status">
                  Check that the source is available and the repository has free space before
                  retrying.
                </p>
              )}
            </section>
          )}
          {tab === 'Settings' && (
            <section className={surface + ' grid gap-4'}>
              <h2 className="text-xl font-medium">Local repository</h2>
              <p>
                Backup stores encrypted snapshots in its application data directory. Keep a separate
                copy of the repository. Store the recovery password somewhere secure.
              </p>
              {last && (
                <a className="w-fit underline" href="/api/apps/backup/recovery">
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
    </main>
  )
}

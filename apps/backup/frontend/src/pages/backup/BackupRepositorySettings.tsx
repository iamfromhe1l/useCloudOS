import { Button } from '@usecloud/ui'

import { type Job, planRoute } from '@/shared/api'

const checkLabels: Record<Job['status'], string> = {
  running: 'In progress',
  succeeded: 'Passed',
  failed: 'Failed',
  interrupted: 'Interrupted',
  cancelled: 'Cancelled',
  skipped: 'Skipped',
}

export function repositoryCheckOutcome(check?: Job) {
  return check ? checkLabels[check.status] : 'Never checked'
}

export function BackupRepositorySettings({
  planId,
  external,
  hasSnapshot,
  check,
  disabled,
  runCheck,
  className,
}: {
  planId: string
  external: boolean
  hasSnapshot: boolean
  check?: Job
  disabled: boolean
  runCheck: () => void
  className: string
}) {
  const started = check && new Date(check.time)
  return (
    <section className={className + ' grid gap-4'} aria-label="Backup repository">
      <h2 className="text-xl font-medium">Backup repository</h2>
      <p>
        {external
          ? 'Backup stores encrypted snapshots on the configured drive.'
          : 'Backup stores encrypted snapshots in its application data directory.'}{' '}
        Keep a separate copy of the repository. Store the recovery password somewhere secure.
      </p>
      {hasSnapshot && (
        <a className="w-fit underline" href={'/api/apps/backup/' + planRoute('recovery', planId)}>
          Download recovery password
        </a>
      )}
      <div className="grid gap-2">
        <div role="status">
          <dl className="grid gap-2">
            <div>
              <dt className="font-medium">Latest repository check</dt>
              <dd>{repositoryCheckOutcome(check)}</dd>
            </div>
            {started && Number.isFinite(started.getTime()) && started.getUTCFullYear() > 1 && (
              <div>
                <dt className="font-medium">Check started</dt>
                <dd>
                  <time dateTime={started.toISOString()}>{started.toLocaleString()}</time>
                </dd>
              </div>
            )}
          </dl>
        </div>
        <p className="text-sm text-on-surface-variant">
          Restic checks repository structure and reads all stored data packs. A restore drill is a
          separate test.
        </p>
        <Button
          className="w-fit rounded-shape-control"
          tone="neutral"
          disabled={disabled}
          onClick={runCheck}
        >
          Check repository integrity
        </Button>
      </div>
    </section>
  )
}

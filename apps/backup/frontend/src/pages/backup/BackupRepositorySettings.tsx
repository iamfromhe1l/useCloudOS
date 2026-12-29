import { Button, Icon, InfoRow } from '@usecloud/ui'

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
    <section className={className + ' @container'} aria-label="Backup repository">
      <div className="grid gap-4 @min-[38rem]:grid-cols-2">
        <div className="grid content-start justify-items-start gap-3">
          <Icon
            name="storage"
            className="size-12 rounded-full bg-secondary-container p-3 text-on-secondary-container"
          />
          <h2 className="text-title-large font-semibold">Backup repository</h2>
          <p>
            {external
              ? 'Backup stores encrypted snapshots on the configured drive.'
              : 'Backup stores encrypted snapshots in its application data directory.'}{' '}
            Keep a separate copy of the repository. Store the recovery password somewhere secure.
          </p>
          {hasSnapshot && (
            <a
              className="w-fit underline"
              href={'/api/apps/backup/' + planRoute('recovery', planId)}
            >
              Download recovery password
            </a>
          )}
        </div>
        <div className="grid content-start gap-3 rounded-shape-large bg-surface-container p-4">
          <div role="status">
            <dl className="grid gap-2">
              <InfoRow label="Latest repository check" value={repositoryCheckOutcome(check)} />
              {started && Number.isFinite(started.getTime()) && started.getUTCFullYear() > 1 && (
                <InfoRow
                  label="Check started"
                  value={<time dateTime={started.toISOString()}>{started.toLocaleString()}</time>}
                />
              )}
            </dl>
          </div>
          <p className="text-body-small text-on-surface-variant">
            Restic checks repository structure and reads all stored data packs. A restore drill is a
            separate test.
          </p>
          <Button className="w-fit" tone="outlined" disabled={disabled} onClick={runCheck}>
            Check repository integrity
          </Button>
        </div>
      </div>
    </section>
  )
}

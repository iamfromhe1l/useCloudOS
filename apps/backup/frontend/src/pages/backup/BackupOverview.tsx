import { Button, InfoRow, StatusChip, TonalSurface } from '@usecloud/ui'

import { type BackupState, type Job } from '@/shared/api'

import { repositoryCheckOutcome } from './BackupRepositorySettings'

function parseBackupTime(value: unknown) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/.test(value)
  ) {
    return null
  }
  const timestamp = new Date(value)
  if (
    Number.isNaN(timestamp.getTime()) ||
    timestamp.toISOString().slice(0, 19) !== value.slice(0, 19)
  ) {
    return null
  }
  return timestamp
}

const attemptLabels: Partial<Record<Job['status'], string>> = {
  running: 'In progress',
  succeeded: 'Completed',
  failed: 'Failed',
  interrupted: 'Interrupted',
  cancelled: 'Cancelled',
  skipped: 'Skipped',
}

const attemptTones: Partial<
  Record<Job['status'], 'success' | 'error' | 'warning' | 'info' | 'neutral'>
> = {
  running: 'info',
  succeeded: 'success',
  failed: 'error',
  interrupted: 'warning',
  cancelled: 'neutral',
  skipped: 'neutral',
}

export function BackupOverview({
  state,
  last,
  lastAttempt,
  check,
  blocked,
  onBackup,
  surface,
}: {
  state: BackupState
  last?: Job
  lastAttempt?: Job
  check?: Job
  blocked: boolean
  onBackup: () => void
  surface: string
}) {
  const confirmedAt = parseBackupTime(last?.time)
  const attemptedAt = parseBackupTime(lastAttempt?.time)
  const attemptLabel = lastAttempt ? (attemptLabels[lastAttempt.status] ?? 'Unknown') : null
  const attemptTone = lastAttempt ? (attemptTones[lastAttempt.status] ?? 'neutral') : 'neutral'

  return (
    <section className={surface + ' grid gap-4'} aria-labelledby="backup-overview-title">
      <div className="grid gap-1">
        <h2 id="backup-overview-title" className="text-xl font-medium">
          {last ? 'Restore point available' : 'Ready for the first backup'}
        </h2>
        <p className="text-body-small text-on-surface-variant">
          {last
            ? 'Your files have a confirmed backup. Here is what was saved and where.'
            : 'Back up your files once to create your first restore point.'}
        </p>
      </div>

      <TonalSurface className="grid gap-1">
        <p className="text-label-medium font-medium text-on-surface-variant">
          Last confirmed backup
        </p>
        {confirmedAt ? (
          <time
            dateTime={confirmedAt.toISOString()}
            className="text-title-large font-medium [overflow-wrap:anywhere]"
          >
            {confirmedAt.toLocaleString()}
          </time>
        ) : (
          <p className="text-title-large font-medium">No backup yet</p>
        )}
      </TonalSurface>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-outline-variant px-3 py-2 text-body-small">
        <span className="font-medium">Last backup attempt</span>
        {lastAttempt ? (
          <>
            <StatusChip tone={attemptTone}>{attemptLabel}</StatusChip>
            {attemptedAt && (
              <time dateTime={attemptedAt.toISOString()} className="text-on-surface-variant">
                {attemptedAt.toLocaleString()}
              </time>
            )}
          </>
        ) : (
          <span className="text-on-surface-variant">No backup attempts yet</span>
        )}
      </div>

      <dl className="grid">
        <InfoRow label="Backed up from" value={state.source} mono />
        <InfoRow
          label="Backed up to"
          value={state.destination === 'media' ? 'Configured backup drive' : 'App storage'}
        />
        <InfoRow label="Repository integrity" value={repositoryCheckOutcome(check)} />
      </dl>

      <div>
        <Button tone="primary" className="rounded-xl" disabled={blocked} onClick={onBackup}>
          Back up now
        </Button>
      </div>
    </section>
  )
}

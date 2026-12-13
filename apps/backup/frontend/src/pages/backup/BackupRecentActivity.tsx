import { Button, StatusChip } from '@usecloud/ui'

import type { BackupState, Job } from '@/shared/api'

import { parseBackupTime } from './backupTime'
import styles from './Workspace.module.css'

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

export function BackupRecentActivity({
  state,
  last,
  lastAttempt,
  stateUnavailable,
  onActivity,
}: {
  state: BackupState
  last?: Job
  lastAttempt?: Job
  stateUnavailable: boolean
  onActivity: () => void
}) {
  const attemptedAt = parseBackupTime(lastAttempt?.time)
  // Scheduled failures are delivered only in Activity. The overview keeps the
  // attempt time but never restates the failure outside Activity.
  const scheduledFailure = Boolean(lastAttempt?.scheduled && lastAttempt?.status === 'failed')
  // A saved running job is current only while the authoritative summary still
  // reports it running; otherwise it is last-reported, not in progress.
  const attemptRunningConfirmed =
    !stateUnavailable &&
    state.latestOperation?.kind === 'backup' &&
    state.latestOperation?.status === 'running'
  let attemptChip: {
    tone: 'success' | 'error' | 'warning' | 'info' | 'neutral'
    label: string
  } | null = null
  if (lastAttempt && !scheduledFailure) {
    if (lastAttempt.status === 'running') {
      attemptChip = attemptRunningConfirmed
        ? { tone: 'info', label: 'In progress' }
        : { tone: 'neutral', label: 'Last reported: running' }
    } else {
      attemptChip = {
        tone: attemptTones[lastAttempt.status] ?? 'neutral',
        label: attemptLabels[lastAttempt.status] ?? 'Unknown',
      }
    }
  }

  // The overview shows only recorded earlier backup attempts. The latest
  // attempt and confirmed point already have their own dedicated roles, and
  // scheduled failures are exclusively delivered in Activity.
  const earlier = (state.jobs ?? [])
    .filter(
      (job) =>
        job.kind === 'backup' &&
        job.time !== lastAttempt?.time &&
        job.time !== last?.time &&
        !(job.scheduled && job.status === 'failed'),
    )
    .slice(0, 2)

  return (
    <section className={styles.activityPreview} aria-label="Recent activity">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-title-medium font-semibold">
          {stateUnavailable ? 'Last known activity' : 'Recent activity'}
        </h3>
        <Button tone="quiet" onClick={onActivity}>
          View activity
        </Button>
      </header>
      <div className={styles.activityRow}>
        <span className="font-medium">
          {stateUnavailable ? 'Last known backup attempt' : 'Last backup attempt'}
        </span>
        {lastAttempt ? (
          <>
            {attemptChip && <StatusChip tone={attemptChip.tone}>{attemptChip.label}</StatusChip>}
            {attemptedAt && lastAttempt.time === last?.time ? (
              <span className="text-on-surface-variant">Same as the confirmed copy</span>
            ) : (
              attemptedAt && (
                <time dateTime={attemptedAt.toISOString()} className="text-on-surface-variant">
                  {attemptedAt.toLocaleString()}
                </time>
              )
            )}
          </>
        ) : (
          <span className="text-on-surface-variant">
            {stateUnavailable ? 'No backup attempts yet (last known)' : 'No backup attempts yet'}
          </span>
        )}
      </div>

      {earlier.map((job, index) => {
        const time = parseBackupTime(job.time)
        const status =
          job.status === 'running'
            ? 'Last reported: running'
            : (attemptLabels[job.status] ?? 'Unknown')
        return (
          <div className={styles.activityRow} key={`${job.time}-${index}`}>
            <span className="font-medium">{job.scheduled ? 'Scheduled backup' : 'Backup'}</span>
            <StatusChip
              tone={job.status === 'running' ? 'neutral' : (attemptTones[job.status] ?? 'neutral')}
            >
              {status}
            </StatusChip>
            {time ? (
              <time dateTime={time.toISOString()} className="text-on-surface-variant">
                {time.toLocaleString()}
              </time>
            ) : (
              <span className="text-on-surface-variant">Timestamp unavailable</span>
            )}
          </div>
        )
      })}
    </section>
  )
}

import { Button, Icon, InfoRow, StatusChip, TonalSurface } from '@usecloud/ui'

import { type BackupState, type Job } from '@/shared/api'

import { repositoryCheckOutcome } from './BackupRepositorySettings'
import styles from './Workspace.module.css'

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

// A read failure must not present a stale last-known state as current, so the
// integrity outcome is qualified and a saved running check is only "In progress"
// while the authoritative summary still confirms it.
function integrityOutcome(
  check: Job | undefined,
  stateUnavailable: boolean,
  runningConfirmed: boolean,
): string {
  if (!check) return stateUnavailable ? 'Never checked (last known)' : 'Never checked'
  if (check.status === 'running') return runningConfirmed ? 'In progress' : 'Last reported: running'
  const label = repositoryCheckOutcome(check)
  return stateUnavailable ? `${label} (last known)` : label
}

export function BackupOverview({
  state,
  last,
  lastAttempt,
  check,
  blocked,
  onBackup,
  stateUnavailable,
  surface,
}: {
  state: BackupState
  last?: Job
  lastAttempt?: Job
  check?: Job
  blocked: boolean
  onBackup: () => void
  stateUnavailable: boolean
  surface: string
}) {
  const confirmedAt = parseBackupTime(last?.time)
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
  const checkRunningConfirmed =
    !stateUnavailable &&
    state.latestOperation?.kind === 'check' &&
    state.latestOperation?.status === 'running'
  const integrityValue = integrityOutcome(check, stateUnavailable, checkRunningConfirmed)

  // A confirmed copy is not a tested restore. Only a trial restore that passed
  // for the latest snapshot counts as a passed trial; every other outcome stays
  // "not verified yet" so an unknown or failed trial is never shown as success.
  const latestSnapshotTrial = last?.snapshot
    ? state.trials?.find((trial) => trial.snapshot === last.snapshot)
    : undefined
  const restoreVerified = latestSnapshotTrial?.status === 'succeeded'
  const trialRunning = latestSnapshotTrial?.status === 'running'
  const trialAt = parseBackupTime(latestSnapshotTrial?.time)
  const restoreChip = restoreVerified
    ? {
        tone: 'success' as const,
        label: stateUnavailable ? 'Trial passed (last known)' : 'Trial passed',
      }
    : {
        tone: 'neutral' as const,
        label: stateUnavailable ? 'Not verified yet (last known)' : 'Not verified yet',
      }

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

  return (
    <section className={surface + ' grid gap-4'} aria-labelledby="backup-overview-title">
      <div className="grid gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="backup-overview-title" className="text-xl font-medium">
            {last
              ? 'Restore point available'
              : blocked || stateUnavailable
                ? 'First backup unconfirmed'
                : 'Ready for the first backup'}
          </h2>
          {stateUnavailable && <StatusChip tone="warning">Last known</StatusChip>}
        </div>
        <p className="text-body-small text-on-surface-variant">
          {last
            ? 'Your files have a confirmed backup. A completed backup does not by itself confirm a tested restore.'
            : blocked
              ? 'Wait for current availability before starting the first backup.'
              : 'Back up your files once to create your first restore point.'}
        </p>
        {stateUnavailable && (
          <p className="text-body-small text-on-surface-variant">
            Current availability is unconfirmed. This overview shows the last known state.
          </p>
        )}
      </div>

      <div className={styles.facts}>
        <div className={styles.copy}>
          <Icon name="backup" className="size-7" />
          <p className="text-label-medium font-medium">Last confirmed backup</p>
          {confirmedAt ? (
            <time
              dateTime={confirmedAt.toISOString()}
              className="text-title-large font-medium [overflow-wrap:anywhere]"
            >
              {confirmedAt.toLocaleString()}
            </time>
          ) : last ? (
            <p className="text-title-large font-medium">Timestamp unavailable</p>
          ) : (
            <p className="text-title-large font-medium">
              {stateUnavailable ? 'No backup yet (last known)' : 'No backup yet'}
            </p>
          )}
        </div>
        {last && (
          <TonalSurface className="grid gap-2">
            <p className="text-label-medium font-medium text-on-surface-variant">Tested restore</p>
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip tone={restoreChip.tone}>{restoreChip.label}</StatusChip>
              {restoreVerified && trialAt && (
                <span className="text-body-small text-on-surface-variant">
                  Started <time dateTime={trialAt.toISOString()}>{trialAt.toLocaleString()}</time>
                </span>
              )}
            </div>
            {restoreVerified ? (
              <p className="text-body-small text-on-surface-variant">
                A passed trial confirms this stored version could be read on this server at the time
                of the test. It is not a guarantee of a full or future restore, or of restoring on
                another device.
              </p>
            ) : stateUnavailable ? (
              <p className="text-body-small text-on-surface-variant">
                Current availability is unconfirmed. Wait for the connection to be restored to check
                this stored version on this server.
              </p>
            ) : state.latestOperation?.status === 'unknown' ? (
              <p className="text-body-small text-on-surface-variant">
                Wait for Backup to confirm availability before testing this restore point.
              </p>
            ) : trialRunning ? (
              <p className="text-body-small text-on-surface-variant">
                A trial restore is in progress. Wait for it to finish to see whether this stored
                version can be read on this server.
              </p>
            ) : (
              <p className="text-body-small text-on-surface-variant">
                Run a trial restore in the Restore section to check this stored version on this
                server.
              </p>
            )}
          </TonalSurface>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-outline-variant px-3 py-2 text-body-small">
        <span className="font-medium">
          {stateUnavailable ? 'Last known backup attempt' : 'Last backup attempt'}
        </span>
        {lastAttempt ? (
          <>
            {attemptChip && <StatusChip tone={attemptChip.tone}>{attemptChip.label}</StatusChip>}
            {attemptedAt && (
              <time dateTime={attemptedAt.toISOString()} className="text-on-surface-variant">
                {attemptedAt.toLocaleString()}
              </time>
            )}
          </>
        ) : (
          <span className="text-on-surface-variant">
            {stateUnavailable ? 'No backup attempts yet (last known)' : 'No backup attempts yet'}
          </span>
        )}
      </div>

      <dl className="grid">
        <InfoRow label={last ? 'Backed up from' : 'Source'} value={state.source} mono />
        <InfoRow
          label={last ? 'Backed up to' : 'Destination'}
          value={state.destination === 'media' ? 'Configured backup drive' : 'App storage'}
        />
        <InfoRow
          label={stateUnavailable ? 'Last known schedule' : 'Backup schedule'}
          value={
            state.schedule?.paused
              ? 'Paused'
              : ({
                  daily: 'Daily',
                  weekly: 'Weekly',
                  '6h': 'Every 6 hours',
                  '12h': 'Every 12 hours',
                  manual: 'Manual only',
                }[state.schedule?.cadence ?? 'manual'] ?? 'Unknown frequency')
          }
        />
        <InfoRow label="Repository integrity" value={integrityValue} />
      </dl>

      <div className="grid gap-1">
        <Button
          tone="primary"
          className="w-fit rounded-xl"
          disabled={blocked}
          aria-describedby="backup-now-caption"
          onClick={onBackup}
        >
          Back up now
        </Button>
        <p id="backup-now-caption" className="text-body-small text-on-surface-variant">
          Starts a new backup of this plan. Running backups requires administrator access.
        </p>
      </div>
    </section>
  )
}

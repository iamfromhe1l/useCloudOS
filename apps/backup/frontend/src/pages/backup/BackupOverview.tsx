import {
  ActionGroup,
  Button,
  ExpressiveSurface,
  Icon,
  StatusChip,
  TonalSurface,
} from '@usecloud/ui'

import { type BackupState, type Job } from '@/shared/api'

import { BackupRecentActivity } from './BackupRecentActivity'
import { repositoryCheckOutcome, subsetLabel } from './BackupRepositorySettings'
import { parseBackupTime } from './backupTime'
import { confirmedTrialResult, trialDate } from './BackupTrialRestore'
import { PlanFact } from './PlanFact'
import { SourceReview } from './PlanSourceReview'
import { repositoryLabel } from './planSources'
import styles from './Workspace.module.css'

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
  onReviewRestore,
  onActivity,
  stateUnavailable,
}: {
  state: BackupState
  last?: Job
  lastAttempt?: Job
  check?: Job
  blocked: boolean
  onBackup: () => void
  onReviewRestore: () => void
  onActivity: () => void
  stateUnavailable: boolean
}) {
  const confirmedAt = parseBackupTime(last?.time)

  const checkRunningConfirmed =
    !stateUnavailable &&
    state.latestOperation?.kind === 'check' &&
    state.latestOperation?.status === 'running'
  const partial = subsetLabel(state, stateUnavailable)
  const integrityValue = integrityOutcome(check, stateUnavailable, checkRunningConfirmed)

  // A confirmed copy is not a tested restore. Only a trial restore that passed
  // for the latest snapshot counts as a passed trial; every other outcome stays
  // "not verified yet" so an unknown or failed trial is never shown as success.
  const latestSnapshotTrial = last?.snapshot
    ? state.trials?.find((trial) => trial.snapshot === last.snapshot)
    : undefined
  const restoreVerified = Boolean(confirmedTrialResult(latestSnapshotTrial))
  const unconfirmed = latestSnapshotTrial?.status === 'succeeded' && !restoreVerified
  const trialRunning = latestSnapshotTrial?.status === 'running'
  const trialAt = latestSnapshotTrial && trialDate(latestSnapshotTrial.time)
  const restoreChip = restoreVerified
    ? {
        tone: 'success' as const,
        label: stateUnavailable ? 'Trial passed (last known)' : 'Trial passed',
      }
    : {
        tone: 'neutral' as const,
        label: unconfirmed
          ? stateUnavailable
            ? 'Result not confirmed (last known)'
            : 'Result not confirmed'
          : stateUnavailable
            ? 'Not verified yet (last known)'
            : 'Not verified yet',
      }

  return (
    <section className={styles.overview} aria-labelledby="backup-overview-title">
      <header className={styles.overviewHeader}>
        <div className="grid min-w-0 gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="backup-overview-title" className={styles.headline}>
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
              ? 'A completed backup does not by itself confirm a tested restore.'
              : blocked
                ? 'No restore point has been confirmed yet.'
                : 'Back up your files once to create your first restore point.'}
          </p>
          {stateUnavailable && (
            <p className="text-body-small text-on-surface-variant">
              Current availability is unconfirmed. This overview shows the last known state.
            </p>
          )}
        </div>
        <div className={styles.overviewActions}>
          <ActionGroup aria-label="Backup actions">
            <Button
              tone="primary"
              disabled={blocked}
              aria-describedby="backup-now-caption"
              onClick={onBackup}
              icon={<Icon name="backup" className="size-5" />}
            >
              Back up now
            </Button>
            {last && !blocked && !stateUnavailable && !trialRunning && (
              <Button
                tone="outlined"
                onClick={onReviewRestore}
                icon={<Icon name="restartAlt" className="size-5" />}
              >
                Review restore
              </Button>
            )}
          </ActionGroup>
          <p id="backup-now-caption" className="text-body-small text-on-surface-variant">
            Starts a new backup of this plan; requires administrator access.
          </p>
        </div>
      </header>

      <div className={styles.facts}>
        <ExpressiveSurface
          shape="hero"
          tone={confirmedAt && !stateUnavailable ? 'secondary' : 'neutral'}
          className={styles.copy}
        >
          <div className={styles.copyEmblem}>
            <Icon name="backup" className="size-8" />
          </div>
          <p className="text-label-large font-semibold">Last confirmed backup</p>
          {confirmedAt ? (
            <time dateTime={confirmedAt.toISOString()} className={styles.copyTime}>
              {confirmedAt.toLocaleDateString(undefined, {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}
              <span className={styles.copyClock}>
                {confirmedAt.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
              </span>
            </time>
          ) : last ? (
            <p className={styles.copyTime}>Timestamp unavailable</p>
          ) : (
            <p className={styles.copyTime}>
              {stateUnavailable ? 'No backup yet (last known)' : 'No backup yet'}
            </p>
          )}
        </ExpressiveSurface>
        {last && (
          <TonalSurface className={styles.recovery}>
            <div className={styles.recoveryEmblem}>
              <Icon name="restartAlt" className="size-6" />
            </div>
            <p className="text-label-large font-semibold">Tested restore</p>
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip tone={restoreChip.tone}>
                <span className="text-title-medium font-semibold">{restoreChip.label}</span>
              </StatusChip>
              {(restoreVerified || unconfirmed) && trialAt && (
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

      <dl className={styles.planFacts} aria-label="Plan details">
        <PlanFact
          icon="folder"
          label={stateUnavailable ? 'Last known source' : last ? 'Backed up from' : 'Source'}
          value={state.source}
          mono
        />
        <PlanFact
          icon="hardDrive"
          label={
            stateUnavailable ? 'Last known destination' : last ? 'Backed up to' : 'Destination'
          }
          value={repositoryLabel(state.destination, state.mediaConfigured)}
        />
        <PlanFact
          icon="refresh"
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
        <PlanFact icon="info" label="Repository integrity" value={integrityValue} />
        {partial && <PlanFact icon="storage" label="Partial check" value={partial} />}
      </dl>

      <SourceReview state={state} stale={stateUnavailable} />
      <BackupRecentActivity
        state={state}
        last={last}
        lastAttempt={lastAttempt}
        stateUnavailable={stateUnavailable}
        onActivity={onActivity}
      />
    </section>
  )
}

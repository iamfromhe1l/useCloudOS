import { Button, StatusChip } from '@usecloud/ui'

import type { Schedule } from '@/shared/api'

import styles from './Workspace.module.css'

type Chip = { tone: 'success' | 'neutral' | 'warning' | 'info'; label: string }

// A compact orientation for the first protection journey. It reports the honest
// state of each step and points to the next action using the existing sections,
// so the user is never pushed into a step they did not ask for. A configured
// schedule is reported as scheduled, never as completed protection, and an
// unavailable state is shown as last known rather than current.
export function BackupFirstSteps({
  hasBackup,
  restoreVerified,
  schedule,
  stateUnavailable,
  blockedReason,
  scheduleError,
  onOpenSection,
}: {
  hasBackup: boolean
  restoreVerified: boolean
  schedule?: Schedule
  stateUnavailable: boolean
  blockedReason?: string
  scheduleError?: string
  onOpenSection: (section: 'Restore' | 'Settings') => void
}) {
  const paused = Boolean(schedule?.paused)
  const scheduled = Boolean(schedule && !schedule.paused)

  const stepChip = (done: boolean): Chip =>
    stateUnavailable
      ? { tone: 'warning', label: done ? 'Last known: done' : 'Last known: not yet' }
      : done
        ? { tone: 'success', label: 'Done' }
        : { tone: 'neutral', label: 'Not yet' }

  const regularChip: Chip = stateUnavailable
    ? { tone: 'warning', label: 'Last known' }
    : scheduleError
      ? { tone: 'warning', label: 'Schedule error' }
      : paused
        ? { tone: 'warning', label: 'Paused' }
        : scheduled
          ? { tone: 'info', label: 'Scheduled' }
          : { tone: 'neutral', label: 'Not yet' }

  const steps: { label: string; chip: Chip }[] = [
    { label: 'Plan created', chip: stepChip(true) },
    { label: 'First backup', chip: stepChip(hasBackup) },
    { label: 'Restore check (optional)', chip: stepChip(restoreVerified) },
    { label: 'Regular backups (optional)', chip: regularChip },
  ]

  // The next action follows the journey but never forces a step. An unavailable
  // state never presents a current success or pushes an action, because the
  // last-known data may be stale.
  let next: { text: string; section?: 'Restore' | 'Settings'; action?: string }
  if (stateUnavailable) {
    next = { text: 'Current state is unconfirmed. Wait for Backup to confirm before acting.' }
  } else if (blockedReason) {
    next = { text: blockedReason }
  } else if (scheduleError) {
    next = {
      text: 'Backup could not confirm the schedule. Check Settings before relying on it.',
      section: 'Settings',
      action: 'Open Settings',
    }
  } else if (!hasBackup) {
    next = { text: 'Run your first backup to create a restore point.' }
  } else if (!restoreVerified) {
    next = {
      text: 'Check this stored version with a trial restore.',
      section: 'Restore',
      action: 'Open Restore',
    }
  } else if (paused) {
    // A paused schedule is not regular protection; point to resuming it in the
    // existing Settings section rather than claiming copies are current.
    next = {
      text: 'Regular backups are paused. Resume the schedule in Settings to keep copies current.',
      section: 'Settings',
      action: 'Open Settings',
    }
  } else if (!scheduled) {
    next = {
      text: 'Set a regular backup schedule to keep copies current.',
      section: 'Settings',
      action: 'Open Settings',
    }
  } else {
    // All steps are complete: state the confirmed facts, not a guarantee of
    // future protection. A configured schedule is not proof copies will run.
    next = { text: 'Your last copy and restore check passed, and regular backups are scheduled.' }
  }

  return (
    <section
      className={styles.panel + ' @container grid gap-3'}
      aria-labelledby="backup-first-steps-title"
    >
      <h2 id="backup-first-steps-title" className="text-title-large font-semibold">
        First protection steps
      </h2>
      <ol className="grid gap-1 @min-[28rem]:grid-cols-2 @min-[56rem]:grid-cols-4">
        {steps.map((step, index) => (
          <li
            key={step.label}
            className="grid content-start justify-items-start gap-2 rounded-shape-row bg-surface-container p-3 first:rounded-tl-shape-large last:rounded-br-shape-large"
          >
            <div className={styles.step}>
              <span aria-hidden="true">{index + 1}</span>
              <StatusChip tone={step.chip.tone}>{step.chip.label}</StatusChip>
            </div>
            <span className="min-w-0 [overflow-wrap:anywhere]">{step.label}</span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-body-small text-on-surface-variant">{next.text}</p>
        {next.section && next.action && (
          <Button
            shape="control"
            tone="tonal"
            onClick={() => onOpenSection(next.section as 'Restore' | 'Settings')}
          >
            {next.action}
          </Button>
        )}
      </div>
    </section>
  )
}

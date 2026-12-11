import { Button, StatusChip } from '@usecloud/ui'

import type { Schedule } from '@/shared/api'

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
  onOpenSection,
}: {
  hasBackup: boolean
  restoreVerified: boolean
  schedule?: Schedule
  stateUnavailable: boolean
  onOpenSection: (section: 'Restore' | 'Settings') => void
}) {
  const paused = Boolean(schedule?.paused)
  const scheduled = Boolean(schedule && !schedule.paused)

  // A completed step during an unavailable read is only last known, never a
  // current success.
  const stepChip = (done: boolean): Chip =>
    stateUnavailable && done
      ? { tone: 'warning', label: 'Last known' }
      : done
        ? { tone: 'success', label: 'Done' }
        : { tone: 'neutral', label: 'Not yet' }

  // The regular-backup step reflects the schedule's real state: a configured
  // schedule is "Scheduled" and a paused one is "Paused"; neither is a claim that
  // copies are currently being made or that files are protected. While the state
  // is unavailable the schedule itself is only last known.
  const regularChip: Chip = stateUnavailable
    ? { tone: 'warning', label: 'Last known' }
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
      className="grid gap-3 rounded-2xl bg-[var(--uc-surface-container)] p-4 sm:p-6"
      aria-labelledby="backup-first-steps-title"
    >
      <h2 id="backup-first-steps-title" className="text-xl font-medium">
        First protection steps
      </h2>
      <ol className="grid gap-2">
        {steps.map((step) => (
          <li key={step.label} className="flex flex-wrap items-center gap-2">
            <StatusChip tone={step.chip.tone}>{step.chip.label}</StatusChip>
            <span className="min-w-0 [overflow-wrap:anywhere]">{step.label}</span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-body-small text-on-surface-variant">{next.text}</p>
        {next.section && next.action && (
          <Button
            className="rounded-xl"
            tone="neutral"
            onClick={() => onOpenSection(next.section as 'Restore' | 'Settings')}
          >
            {next.action}
          </Button>
        )}
      </div>
    </section>
  )
}
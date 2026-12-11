import { Button, StatusChip } from '@usecloud/ui'

import type { Schedule } from '@/shared/api'

// A compact orientation for the first protection journey. It reports the honest
// state of each step (a confirmed copy is not a tested restore, and a schedule is
// optional) and points to the next action using the existing sections, so the
// user is never pushed into a step they did not ask for.
export function BackupFirstSteps({
  hasBackup,
  restoreVerified,
  schedule,
  onOpenSection,
}: {
  hasBackup: boolean
  restoreVerified: boolean
  schedule?: Schedule
  onOpenSection: (section: 'Restore' | 'Settings') => void
}) {
  const regularOn = Boolean(schedule && !schedule.paused)
  const steps = [
    { label: 'Plan created', done: true },
    { label: 'First backup', done: hasBackup },
    { label: 'Restore check (optional)', done: restoreVerified },
    { label: 'Regular backups (optional)', done: regularOn },
  ]

  // The next action follows the journey but never forces a step: the first
  // backup is started from the overview below, the trial restore and the
  // schedule are optional and open their existing sections.
  let next: { text: string; section?: 'Restore' | 'Settings'; action?: string } = {
    text: 'Run your first backup to create a restore point.',
  }
  if (hasBackup && !restoreVerified) {
    next = {
      text: 'Check this stored version with a trial restore.',
      section: 'Restore',
      action: 'Open Restore',
    }
  } else if (hasBackup && restoreVerified && !regularOn) {
    next = {
      text: 'Set a regular backup schedule to keep copies current.',
      section: 'Settings',
      action: 'Open Settings',
    }
  } else if (hasBackup && restoreVerified && regularOn) {
    next = { text: 'Your files are backed up and regularly protected.' }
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
            <StatusChip tone={step.done ? 'success' : 'neutral'}>
              {step.done ? 'Done' : 'Not yet'}
            </StatusChip>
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

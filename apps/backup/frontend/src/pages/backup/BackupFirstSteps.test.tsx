import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Schedule } from '@/shared/api'

import { BackupFirstSteps } from './BackupFirstSteps'

const schedule: Schedule = { cadence: 'daily', next: '2026-12-02T09:00:00Z' }
const pausedSchedule: Schedule = { cadence: 'daily', next: '2026-12-02T09:00:00Z', paused: true }

function render(overrides: {
  hasBackup?: boolean
  restoreVerified?: boolean
  schedule?: Schedule
  stateUnavailable?: boolean
}) {
  return renderToStaticMarkup(
    <BackupFirstSteps
      hasBackup={overrides.hasBackup ?? false}
      restoreVerified={overrides.restoreVerified ?? false}
      schedule={overrides.schedule}
      stateUnavailable={overrides.stateUnavailable ?? false}
      onOpenSection={() => {}}
    />,
  )
}

describe('Backup first protection steps', () => {
  it('reports an unavailable state as last known without a current success', () => {
    const markup = render({
      hasBackup: true,
      restoreVerified: true,
      schedule,
      stateUnavailable: true,
    })
    expect(markup).toContain('Last known')
    expect(markup).toContain(
      'Current state is unconfirmed. Wait for Backup to confirm before acting.',
    )
    expect(markup).not.toContain('Done')
    expect(markup).not.toContain('Scheduled')
    expect(markup).not.toContain('Your last copy and restore check passed')
  })

  it('reports a configured schedule as scheduled, not completed protection', () => {
    const markup = render({ hasBackup: true, restoreVerified: true, schedule })
    expect(markup).toContain('Scheduled')
    expect(markup).toContain(
      'Your last copy and restore check passed, and regular backups are scheduled.',
    )
    expect(markup).not.toContain('regularly protected')
  })

  it('reports a paused schedule as paused and points to resuming it', () => {
    const markup = render({ hasBackup: true, restoreVerified: true, schedule: pausedSchedule })
    expect(markup).toContain('Paused')
    expect(markup).not.toContain('Scheduled')
    expect(markup).toContain('Regular backups are paused.')
    expect(markup).not.toContain('Your last copy and restore check passed')
  })

  it('does not claim protection from a configured schedule before a confirmed copy', () => {
    const markup = render({ hasBackup: false, restoreVerified: false, schedule })
    expect(markup).toContain('Scheduled')
    expect(markup).toContain('Run your first backup to create a restore point.')
    expect(markup).not.toContain('regularly protected')
    expect(markup).not.toContain('Your last copy and restore check passed')
  })
})
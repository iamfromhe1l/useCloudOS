import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Job } from '@/shared/api'

import { BackupActivity } from './BackupActivity'

const time = '2026-01-02T12:00:00Z'

describe('Backup Activity presentation', () => {
  it('distinguishes confirmed empty history from unavailable history', () => {
    const empty = renderToStaticMarkup(
      <BackupActivity jobs={[]} stateUnavailable={false} className="" />,
    )
    expect(empty).toContain('No recorded attempts for this plan yet.')
    const unavailable = renderToStaticMarkup(
      <BackupActivity jobs={[]} stateUnavailable className="" />,
    )
    expect(unavailable).toContain('No last known history is available yet.')
    expect(unavailable).not.toContain('No recorded attempts')
  })

  it.each([
    ['running', 'The operation has not finished.'],
    ['succeeded', 'The operation completed.'],
    ['failed', 'The operation did not complete successfully.'],
    ['interrupted', 'The operation stopped before completion.'],
    ['cancelled', 'The operation was cancelled.'],
    ['skipped', 'The operation was not run.'],
  ] as const)('explains %s without replacing the recorded status', (status, explanation) => {
    const job: Job = { kind: 'backup', status, time, scheduled: true }
    const markup = renderToStaticMarkup(
      <BackupActivity
        jobs={[job]}
        latestOperation={{ kind: job.kind, status }}
        stateUnavailable={false}
        className=""
      />,
    )
    expect(markup).toContain('Scheduled backup')
    expect(markup).toContain('>' + status + '<')
    expect(markup).toContain(explanation)
    expect(markup).toContain('dateTime="' + time + '"')
    expect(markup).toContain('does not by itself')
  })

  it('does not treat saved running history as active when a fresh summary is unknown', () => {
    const markup = renderToStaticMarkup(
      <BackupActivity
        jobs={[{ kind: 'backup', status: 'running', time }]}
        latestOperation={{ kind: 'backup', status: 'unknown' }}
        stateUnavailable={false}
        className=""
      />,
    )
    expect(markup).toContain('Status unknown')
    expect(markup).toContain('Last reported: running')
    expect(markup).toContain('The operation had not finished at the last report.')
    expect(markup).not.toContain('The operation has not finished.')
    expect(markup).not.toContain('Activity could not be refreshed.')
  })

  it('labels cached rows, keeps the last reported running status and preserves errors', () => {
    const markup = renderToStaticMarkup(
      <BackupActivity
        jobs={[
          { kind: 'check', status: 'running', time },
          {
            kind: 'backup',
            status: 'failed',
            time: '2026-01-01T12:00:00Z',
            error: 'Fixture error',
          },
        ]}
        latestOperation={{ kind: 'check', status: 'unknown' }}
        stateUnavailable
        className=""
      />,
    )
    expect(markup).toContain('Showing last known information')
    expect(markup).toContain('Last reported: running')
    expect(markup).toContain('Last reported status.')
    expect(markup).toContain('Integrity check')
    expect(markup).toContain('Fixture error')
    expect(markup).toContain('Status unknown')
  })
})

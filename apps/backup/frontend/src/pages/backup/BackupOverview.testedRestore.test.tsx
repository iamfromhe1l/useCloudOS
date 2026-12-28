import { describe, expect, it } from 'vitest'

import { render, succeeded } from './testHelpers'

const result = { bytes: 12, files: 0, directories: 0, folder: false }

describe('Backup overview tested restore', () => {
  it('surfaces the completed-backup versus tested-restore distinction at the heading', () => {
    const markup = render({ last: succeeded('2026-12-01T10:00:00Z', 'snap-1') })
    expect(markup).toContain('A completed backup does not by itself confirm a tested restore')
  })

  it('reports the tested restore as not verified when no trial passed', () => {
    const markup = render({ last: succeeded('2026-12-01T10:00:00Z', 'snap-1') })
    expect(markup).toContain('Tested restore')
    expect(markup).toContain('Not verified yet')
    expect(markup).toContain('Run a trial restore in the Restore section')
    expect(markup).toContain('check this stored version on this server')
    expect(markup).not.toContain('Trial passed')
    expect(markup).not.toContain('Verified')
  })

  it('reports the tested restore as a passed trial when a trial passed for the latest snapshot', () => {
    const markup = render({
      last: succeeded('2026-12-01T10:00:00Z', 'snap-1'),
      trials: [{ snapshot: 'snap-1', status: 'succeeded', result, time: '2026-12-02T10:00:00Z' }],
    })
    expect(markup).toContain('Tested restore')
    expect(markup).toContain('Trial passed')
    expect(markup).toContain('Started')
    expect(markup).toContain('dateTime="2026-12-02T10:00:00.000Z"')
    expect(markup).not.toContain('Not verified yet')
  })

  it('states the passed-trial boundary instead of promising a full restore', () => {
    const markup = render({
      last: succeeded('2026-12-01T10:00:00Z', 'snap-1'),
      trials: [{ snapshot: 'snap-1', status: 'succeeded', result, time: '2026-12-02T10:00:00Z' }],
    })
    expect(markup).toContain('could be read on this server at the time of the test')
    expect(markup).toContain('not a guarantee of a full or future restore')
    expect(markup).toContain('restoring on another device')
  })

  it('does not treat a trial for an older snapshot as verifying the latest backup', () => {
    const markup = render({
      last: succeeded('2026-12-01T10:00:00Z', 'snap-1'),
      trials: [{ snapshot: 'snap-old', status: 'succeeded', result, time: '2026-11-02T10:00:00Z' }],
    })
    expect(markup).toContain('Not verified yet')
    expect(markup).not.toContain('Trial passed')
    expect(markup).not.toContain('Verified')
  })

  it('never shows a failed or interrupted trial as a passed restore', () => {
    const failed = render({
      last: succeeded('2026-12-01T10:00:00Z', 'snap-1'),
      trials: [{ snapshot: 'snap-1', status: 'failed', time: '2026-12-02T10:00:00Z' }],
    })
    expect(failed).toContain('Not verified yet')
    expect(failed).not.toContain('Trial passed')
    expect(failed).not.toContain('Verified')
    expect(failed).not.toContain('Failed')
    const interrupted = render({
      last: succeeded('2026-12-01T10:00:00Z', 'snap-1'),
      trials: [{ snapshot: 'snap-1', status: 'interrupted', time: '2026-12-02T10:00:00Z' }],
    })
    expect(interrupted).toContain('Not verified yet')
    expect(interrupted).not.toContain('Trial passed')
    expect(interrupted).not.toContain('Verified')
  })

  it('does not treat a running trial as a passed restore', () => {
    const markup = render({
      last: succeeded('2026-12-01T10:00:00Z', 'snap-1'),
      trials: [{ snapshot: 'snap-1', status: 'running', time: '2026-12-02T10:00:00Z' }],
    })
    expect(markup).toContain('Not verified yet')
    expect(markup).not.toContain('Trial passed')
    expect(markup).not.toContain('Verified')
    expect(markup).toContain('A trial restore is in progress')
    expect(markup).toContain('Wait for it to finish')
    expect(markup).not.toContain('Run a trial restore in the Restore section')
  })

  it('waits for the connection instead of offering a trial restore when the read fails', () => {
    const markup = render({
      last: succeeded('2026-12-01T10:00:00Z', 'snap-1'),
      stateUnavailable: true,
    })
    expect(markup).toContain('Not verified yet (last known)')
    expect(markup).toContain('Current availability is unconfirmed')
    expect(markup).toContain('Wait for the connection to be restored')
    expect(markup).not.toContain('Run a trial restore in the Restore section')
  })

  it('retains the trial date without claiming success when the service withholds evidence', () => {
    const markup = render({
      last: succeeded('2025-01-01T12:00:00Z', 'snap-1'),
      trials: [{ snapshot: 'snap-1', status: 'succeeded', time: '2025-01-01T11:59:00Z' }],
    })
    expect(markup).toContain('Result not confirmed')
    expect(markup).toContain('2025-01-01T11:59:00.000Z')
    expect(markup).not.toContain('Trial passed')
    expect(markup).toContain('Run a trial restore')
  })

  it.each(['not-a-date', '0001-01-01T00:00:00Z'])(
    'withholds a passed trial with unusable timestamp %s',
    (time) => {
      const markup = render({
        last: succeeded('2026-12-01T10:00:00Z', 'snap-1'),
        trials: [{ snapshot: 'snap-1', status: 'succeeded', result, time }],
      })
      expect(markup).not.toContain('Trial passed')
      expect(markup).toContain('Result not confirmed')
      expect(markup).not.toContain('Started')
      expect(markup).not.toContain('could be read on this server')
    },
  )

  it('qualifies a cached passed trial as last known when the read fails', () => {
    const trials = [
      { snapshot: 'snap-1', status: 'succeeded', result, time: '2026-12-02T10:00:00Z' },
    ]
    expect(
      render({ last: succeeded('2026-12-01T10:00:00Z', 'snap-1'), trials, stateUnavailable: true }),
    ).toContain('Trial passed (last known)')
    expect(render({ last: succeeded('2026-12-01T10:00:00Z', 'snap-1'), trials })).toContain(
      'Trial passed',
    )
  })

  it('omits the tested restore surface before the first backup', () => {
    const markup = render({})
    expect(markup).not.toContain('Tested restore')
    expect(markup).not.toContain('Not verified yet')
  })

  it('clarifies what the backup action does and links its caption', () => {
    const markup = render({})
    expect(markup).toContain('Starts a new backup of this plan')
    expect(markup).toContain('requires administrator access')
    expect(markup).toContain('aria-describedby="backup-now-caption"')
    expect(markup).toContain('id="backup-now-caption"')
  })
})

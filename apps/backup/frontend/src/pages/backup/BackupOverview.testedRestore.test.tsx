import { describe, expect, it } from 'vitest'

import { render, succeeded } from './testHelpers'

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
    expect(markup).not.toContain('Verified')
  })

  it('reports the tested restore as verified when a trial passed for the latest snapshot', () => {
    const markup = render({
      last: succeeded('2026-12-01T10:00:00Z', 'snap-1'),
      trials: [{ snapshot: 'snap-1', status: 'succeeded', time: '2026-12-02T10:00:00Z' }],
    })
    expect(markup).toContain('Tested restore')
    expect(markup).toContain('Verified')
    expect(markup).toContain('dateTime="2026-12-02T10:00:00.000Z"')
    expect(markup).not.toContain('Not verified yet')
  })

  it('does not treat a trial for an older snapshot as verifying the latest backup', () => {
    const markup = render({
      last: succeeded('2026-12-01T10:00:00Z', 'snap-1'),
      trials: [{ snapshot: 'snap-old', status: 'succeeded', time: '2026-11-02T10:00:00Z' }],
    })
    expect(markup).toContain('Not verified yet')
    expect(markup).not.toContain('Verified')
  })

  it('never shows a failed or interrupted trial as a verified restore', () => {
    const failed = render({
      last: succeeded('2026-12-01T10:00:00Z', 'snap-1'),
      trials: [{ snapshot: 'snap-1', status: 'failed', time: '2026-12-02T10:00:00Z' }],
    })
    expect(failed).toContain('Not verified yet')
    expect(failed).not.toContain('Verified')
    expect(failed).not.toContain('Failed')
    const interrupted = render({
      last: succeeded('2026-12-01T10:00:00Z', 'snap-1'),
      trials: [{ snapshot: 'snap-1', status: 'interrupted', time: '2026-12-02T10:00:00Z' }],
    })
    expect(interrupted).toContain('Not verified yet')
    expect(interrupted).not.toContain('Verified')
  })

  it('qualifies a cached verified restore as last known when the read fails', () => {
    const trials = [{ snapshot: 'snap-1', status: 'succeeded', time: '2026-12-02T10:00:00Z' }]
    expect(
      render({ last: succeeded('2026-12-01T10:00:00Z', 'snap-1'), trials, stateUnavailable: true }),
    ).toContain('Verified (last known)')
    expect(render({ last: succeeded('2026-12-01T10:00:00Z', 'snap-1'), trials })).toContain(
      'Verified',
    )
  })

  it('omits the tested restore surface before the first backup', () => {
    const markup = render({})
    expect(markup).not.toContain('Tested restore')
    expect(markup).not.toContain('Not verified yet')
  })

  it('clarifies what the backup action does', () => {
    const markup = render({})
    expect(markup).toContain('Starts a new backup of this plan')
    expect(markup).toContain('requires administrator access')
  })
})

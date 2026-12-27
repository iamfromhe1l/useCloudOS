import { describe, expect, it } from 'vitest'

import { type Job } from '@/shared/api'

import { render, succeeded } from './testHelpers'

describe('Backup overview', () => {
  it('leads with the confirmed backup date and keeps the established heading', () => {
    const markup = render({ last: succeeded('2026-12-01T10:00:00Z', 'snap-1') })
    expect(markup).toContain('Restore point available')
    expect(markup).toContain('Last confirmed backup')
    expect(markup).toContain('dateTime="2026-12-01T10:00:00.000Z"')
    expect(markup).toContain('Back up now')
  })

  it('states an explicit unknown instead of assuming a first success', () => {
    const markup = render({})
    expect(markup).toContain('Ready for the first backup')
    expect(markup).toContain('No backup yet')
    expect(markup).toContain('No backup attempts yet')
    expect(markup).not.toContain('Completed')
  })

  it('separates a failed last attempt from an older confirmed backup', () => {
    const markup = render({
      last: succeeded('2026-11-01T09:00:00Z', 'old'),
      lastAttempt: { kind: 'backup', status: 'failed', time: '2026-12-05T09:00:00Z' },
    })
    expect(markup).toContain('Restore point available')
    expect(markup).toContain('dateTime="2026-11-01T09:00:00.000Z"')
    expect(markup).toContain('Last backup attempt')
    expect(markup).toContain('Failed')
    expect(markup).not.toContain('Completed')
  })

  it('never promotes an unrecognized attempt status to success', () => {
    const markup = render({
      lastAttempt: {
        kind: 'backup',
        status: 'mystery' as Job['status'],
        time: '2026-12-05T09:00:00Z',
      },
    })
    expect(markup).toContain('Unknown')
    expect(markup).not.toContain('Completed')
  })

  it('does not render a fabricated time for an invalid attempt timestamp', () => {
    const markup = render({
      last: succeeded('2026-11-01T09:00:00Z', 'old'),
      lastAttempt: { kind: 'backup', status: 'failed', time: 'yesterday' },
    })
    expect(markup).toContain('dateTime="2026-11-01T09:00:00.000Z"')
    expect(markup).toContain('Failed')
    expect((markup.match(/<time/g) ?? []).length).toBe(1)
  })

  it('keeps a scheduled failure out of the overview but keeps its attempt time', () => {
    const markup = render({
      last: succeeded('2026-11-01T09:00:00Z', 'old'),
      lastAttempt: {
        kind: 'backup',
        status: 'failed',
        scheduled: true,
        time: '2026-12-05T09:00:00Z',
        error: 'Scheduled backup failed.',
      },
    })
    expect(markup).toContain('Last backup attempt')
    expect(markup).toContain('dateTime="2026-12-05T09:00:00.000Z"')
    expect(markup).not.toContain('Failed')
    expect(markup).not.toContain('Scheduled backup failed.')
  })

  it('does not hide an ordinary manual failure', () => {
    const markup = render({
      lastAttempt: {
        kind: 'backup',
        status: 'failed',
        time: '2026-12-05T09:00:00Z',
        error: 'The backup drive is full.',
      },
    })
    expect(markup).toContain('Failed')
  })

  it('shows in progress only while the summary confirms a running backup', () => {
    const markup = render({
      lastAttempt: { kind: 'backup', status: 'running', time: '2026-12-05T09:00:00Z' },
      latestOperation: { kind: 'backup', status: 'running' },
    })
    expect(markup).toContain('In progress')
  })

  it('reports last-reported running when the summary no longer confirms it', () => {
    const markup = render({
      lastAttempt: { kind: 'backup', status: 'running', time: '2026-12-05T09:00:00Z' },
      latestOperation: { kind: 'backup', status: 'unknown' },
    })
    expect(markup).toContain('Last reported: running')
    expect(markup).not.toContain('In progress')
  })

  it('labels the attempt as last known when the read fails', () => {
    const markup = render({
      lastAttempt: { kind: 'backup', status: 'failed', time: '2026-12-05T09:00:00Z' },
      stateUnavailable: true,
    })
    expect(markup).toContain('Last known backup attempt')
    expect(markup).not.toContain('>Last backup attempt<')
  })

  it('marks a cached empty history as last known instead of confirmed empty', () => {
    const markup = render({ stateUnavailable: true })
    expect(markup).toContain('First backup unconfirmed')
    expect(markup).toContain('No backup yet (last known)')
    expect(markup).toContain('No backup attempts yet (last known)')
    expect(markup).toContain('Never checked (last known)')
    expect(markup).toContain('Last known')
    expect(markup).toContain('Current availability is unconfirmed')
  })

  it('keeps the confirmed empty wording when the read succeeds', () => {
    const markup = render({})
    expect(markup).toContain('No backup yet')
    expect(markup).not.toContain('(last known)')
    expect(markup).not.toContain('Last known')
  })

  it('marks a cached success headline as last known when the read fails', () => {
    const markup = render({
      last: succeeded('2026-11-01T09:00:00Z', 'old'),
      stateUnavailable: true,
    })
    expect(markup).toContain('Restore point available')
    expect(markup).toContain('Last known')
    expect(markup).toContain('Current availability is unconfirmed')
  })

  it('qualifies a cached integrity outcome as last known', () => {
    const check = { kind: 'check', status: 'succeeded', time: '2026-10-20T09:00:00Z' }
    expect(render({ check, stateUnavailable: true })).toContain('Passed (last known)')
    expect(render({ check })).toContain('Passed')
    expect(render({ check })).not.toContain('(last known)')
  })

  it('does not treat a cached running check as current when the summary is unknown', () => {
    const markup = render({
      check: { kind: 'check', status: 'running', time: '2026-12-08T09:00:00Z' },
      latestOperation: { kind: 'check', status: 'unknown' },
    })
    expect(markup).toContain('Last reported: running')
    expect(markup).not.toContain('In progress')
  })

  it('shows a running check as in progress while the summary confirms it', () => {
    const markup = render({
      check: { kind: 'check', status: 'running', time: '2026-12-08T09:00:00Z' },
      latestOperation: { kind: 'check', status: 'running' },
    })
    expect(markup).toContain('In progress')
  })

  it('reports a saved running attempt as last reported when the summary is absent', () => {
    const markup = render({
      lastAttempt: { kind: 'backup', status: 'running', time: '2026-12-05T09:00:00Z' },
    })
    expect(markup).toContain('Last reported: running')
    expect(markup).not.toContain('In progress')
  })

  it('distinguishes an unavailable confirmed timestamp from no backup', () => {
    const markup = render({ last: succeeded('not-a-date', 'snap-1') })
    expect(markup).toContain('Restore point available')
    expect(markup).toContain('Timestamp unavailable')
    expect(markup).not.toContain('No backup yet')
  })

  it('names what and where the backup covers after a confirmed backup', () => {
    const markup = render({
      last: succeeded('2026-11-01T09:00:00Z', 'old'),
      source: 'pictures',
      destination: 'media',
      mediaConfigured: true,
    })
    expect(markup).toContain('Backed up from')
    expect(markup).toContain('pictures')
    expect(markup).toContain('Backed up to')
    expect(markup).toContain('Configured backup drive')
  })

  it('labels the plan source truthfully before the first backup', () => {
    const markup = render({ source: 'pictures', destination: 'media', mediaConfigured: true })
    expect(markup).toContain('Source')
    expect(markup).toContain('pictures')
    expect(markup).toContain('Destination')
    expect(markup).toContain('Configured backup drive')
    expect(markup).not.toContain('Backed up from')
    expect(markup).not.toContain('Backed up to')
  })

  it.each([false, undefined, true])(
    'reflects selected plan drive configuration %s in both places',
    (mediaConfigured) => {
      const markup = render({ destination: 'media', mediaConfigured })
      expect(markup.split('Configured backup drive').length - 1).toBe(
        mediaConfigured === true ? 2 : 0,
      )
      expect(markup).toContain(
        mediaConfigured === true
          ? 'Its connection and availability are not checked'
          : mediaConfigured === false
            ? 'no backup drive location'
            : 'Drive configuration is unknown',
      )
    },
  )

  it('reports app storage for a local destination', () => {
    const markup = render({ destination: 'local' })
    expect(markup).toContain('App storage')
  })

  it('disables the action while the repository is blocked', () => {
    expect(render({ blocked: true })).toContain('disabled=""')
    expect(render({ blocked: false })).not.toContain('disabled=""')
  })
  it('keeps the primary action ahead of the copy and activity and offers only actual restore navigation', () => {
    const last = succeeded('2026-12-01T10:00:00Z', 'snap-1')
    const markup = render({ last, lastAttempt: last })
    expect(markup.indexOf('Back up now')).toBeLessThan(markup.indexOf('Last confirmed backup'))
    expect(markup).toContain('Review restore')
    expect(markup).toContain('View activity')
    expect(markup).toContain('Same as the confirmed copy')
    expect((markup.match(/dateTime="2026-12-01T10:00:00.000Z"/g) ?? []).length).toBe(1)
    expect(render({ last, blocked: true })).not.toContain('Review restore')
  })
  it('previews recorded earlier backups without exposing a scheduled failure', () => {
    const last = succeeded('2026-12-01T10:00:00Z', 'snap-1')
    const previous = succeeded('2026-11-10T09:00:00Z', 'older')
    const failed: Job = {
      kind: 'backup',
      status: 'failed',
      time: '2026-11-11T09:00:00Z',
      scheduled: true,
      error: 'Scheduled failure private to Activity',
    }
    const markup = render({ last, lastAttempt: last, jobs: [last, failed, previous] })
    expect(markup).toContain('dateTime="2026-11-10T09:00:00.000Z"')
    expect(markup).not.toContain('2026-11-11T09:00:00.000Z')
    expect(markup).not.toContain('Scheduled failure private to Activity')
  })
})

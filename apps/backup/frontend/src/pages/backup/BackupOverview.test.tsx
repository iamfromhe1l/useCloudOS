import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { type Job } from '@/shared/api'

import { BackupOverview } from './BackupOverview'

const surface = 'rounded-2xl bg-surface p-4'

function render(overrides: {
  last?: Job
  lastAttempt?: Job
  check?: Job
  blocked?: boolean
  source?: string
  destination?: 'local' | 'media'
}) {
  return renderToStaticMarkup(
    <BackupOverview
      state={{
        source: overrides.source ?? '/home/user/documents',
        destination: overrides.destination,
        jobs: [],
      }}
      last={overrides.last}
      lastAttempt={overrides.lastAttempt}
      check={overrides.check}
      blocked={overrides.blocked ?? false}
      onBackup={() => {}}
      surface={surface}
    />,
  )
}

const succeeded = (time: string, snapshot: string): Job => ({
  kind: 'backup',
  status: 'succeeded',
  time,
  snapshot,
})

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

  it('names what and where the backup covers', () => {
    const markup = render({ source: '/home/pictures', destination: 'media' })
    expect(markup).toContain('Backed up from')
    expect(markup).toContain('/home/pictures')
    expect(markup).toContain('Backed up to')
    expect(markup).toContain('Configured backup drive')
  })

  it('reports app storage for a local destination', () => {
    const markup = render({ destination: 'local' })
    expect(markup).toContain('App storage')
  })

  it('disables the action while the repository is blocked', () => {
    expect(render({ blocked: true })).toContain('disabled=""')
    expect(render({ blocked: false })).not.toContain('disabled=""')
  })
})

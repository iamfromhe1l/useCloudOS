import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { LatestOperation } from './LatestOperation'

describe('Backup latest operation', () => {
  it('does not replace legacy history when the summary is absent', () => {
    expect(renderToStaticMarkup(<LatestOperation />)).toBe('')
  })

  it('names a running integrity check and marks up a valid start time', () => {
    const markup = renderToStaticMarkup(
      <LatestOperation
        operation={{ kind: 'check', status: 'running', startedAt: '2026-12-04T12:00:00Z' }}
      />,
    )
    expect(markup).toContain('Latest: Integrity check')
    expect(markup).toContain('role="status">In progress')
    expect(markup).toContain('dateTime="2026-12-04T12:00:00.000Z"')
  })

  it.each(['unknown', 'constructor', ''])('never promotes an unknown status (%s)', (status) => {
    const markup = renderToStaticMarkup(
      <LatestOperation operation={{ kind: 'backup', status, startedAt: 'yesterday' }} />,
    )
    expect(markup).toContain('Status unknown')
    expect(markup).not.toContain('<time')
    expect(markup).not.toContain('Completed')
  })

  it('does not normalize an invalid calendar date into a different start time', () => {
    const markup = renderToStaticMarkup(
      <LatestOperation
        operation={{ kind: 'backup', status: 'failed', startedAt: '2026-02-31T12:00:00Z' }}
      />,
    )
    expect(markup).not.toContain('<time')
  })

  it('preserves a skipped scheduled outcome without styling it as success', () => {
    const markup = renderToStaticMarkup(
      <LatestOperation operation={{ kind: 'backup', status: 'skipped' }} />,
    )
    expect(markup).toContain('role="status">Skipped')
    expect(markup).not.toContain('Completed')
  })

  it('does not render a raw kind or trust success for an unrecognized kind', () => {
    const markup = renderToStaticMarkup(
      <LatestOperation operation={{ kind: 'unknown details', status: 'succeeded' }} />,
    )
    expect(markup).toContain('Latest: Operation')
    expect(markup).toContain('Status unknown')
    expect(markup).not.toContain('unknown details')
  })
})

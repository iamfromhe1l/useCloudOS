import { expect, test } from 'vitest'

import { buildReading, publicVersion } from './DiagnosticSummary'

test('support text excludes custom version strings and metadata', () => {
  for (const value of ['dev/private', 'v1.2.3+account', 'v1.2.3\nsecret', 'v1.2.3-token']) {
    expect(publicVersion(value)).toBe('Custom label omitted')
  }
  for (const value of ['dev', '1.2.3', 'v1.2.3-rc.1']) expect(publicVersion(value)).toBe(value)
})

test('no cached build identifiers during a recheck or a paused read', () => {
  const data = { version: 'v1.0.0', commit: 'abcdef0', buildTime: null }
  for (const fetchStatus of ['fetching', 'paused']) {
    const text = buildReading({ data, fetchStatus, isError: false })
    expect(text).toContain('cached values omitted')
    expect(text).not.toMatch(/v1.0.0|abcdef0/)
  }
  expect(buildReading({ fetchStatus: 'idle', isError: true })).toBe('Core build: read failed')
})

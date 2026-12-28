import { expect, it } from 'vitest'

import { indexEntries, migrationChecklist } from './migrationChecklist'

const app = { id: 'files', version: '1.0.0' }
const entry = (id: string, version: string) => ({ manifest: { metadata: { id, version } } })
const exact = indexEntries([entry('files', '1.0.0')])

it('keeps inventory order and requires both comparisons for a match', () => {
  const catalog = indexEntries([entry('backup', '2.0.0'), entry('files', '1.0.0')])
  const review = migrationChecklist(
    [{ id: 'backup', version: '1.0.0' }, app, { id: 'other' }],
    exact,
    catalog,
  )
  expect(review.matches).toBe(1)
  expect(review.unresolved.map((row) => row.app.id)).toEqual(['backup', 'other'])
  expect(review.rows[0]?.offer).toEqual({ status: 'different', version: '2.0.0' })
  expect(review.rows[0]?.steps).toHaveLength(2)
  expect(review.rows[1]?.steps).toEqual([])
  expect(review.rows[2]?.offer.status).toBe('missing')
  expect(
    migrationChecklist([app], indexEntries([entry('files', '1.1.0')]), exact).unresolved,
  ).toHaveLength(1)
})
it('withholds unconfirmed readings independently without inferring absence', () => {
  const denied = migrationChecklist([app], undefined, exact)
  expect(denied.missing).toBe(0)
  expect(denied.matches).toBe(1)
  expect(denied.unresolved[0]?.local.status).toBe('unknown')
  const pending = migrationChecklist([app], exact, undefined)
  expect(pending.installedCount).toBe(1)
  expect(pending.unresolved[0]?.offer.status).toBe('unknown')
})
it('never resolves duplicate IDs to a package or counts them as installed or missing', () => {
  const ambiguous = indexEntries(['1.0.0', '2.0.0', '1.0.0'].map((v) => entry('files', v)))
  expect(ambiguous?.unique.has('files')).toBe(false)
  const review = migrationChecklist([app], ambiguous, ambiguous)
  expect(review).toMatchObject({ matches: 0, installedCount: 0, missing: 0 })
  expect(review.unresolved[0]?.offer).toEqual({ status: 'ambiguous', version: undefined })
})
it('omits nonportable metadata and never equates absent versions', () => {
  const invalid = indexEntries([entry('files', '/private/fixture')])
  const review = migrationChecklist([{ id: 'files' }], exact, invalid)
  expect(review.rows[0]?.local.status).toBe('unspecified')
  expect(review.rows[0]?.offer.status).toBe('unspecified')
  expect(JSON.stringify(review)).not.toContain('private')
})

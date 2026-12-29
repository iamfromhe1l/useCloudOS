import { afterEach, expect, it, vi } from 'vitest'

import { decodeSummary, readSummary, subject } from './supply'

const target = subject(
  {
    app: 'jellyfin',
    metadata: {
      release: 'v1',
      platform: 'linux/amd64',
      revision: 'a'.repeat(40),
      manifestDigest: 'sha256:' + 'b'.repeat(64),
    },
  },
  'webserver',
)
const severity = { critical: 0, high: 1, medium: 0, low: 0, negligible: 0, unknown: 1 }
const fix = { fixed: 1, notFixed: 0, wontFix: 0, unknown: 1 }
const report = {
  observedAt: '2025-01-01T00:00:00.123456789Z',
  databaseBuiltAt: '2024-12-31T00:00:00Z',
  incomplete: true,
  packageCount: 31,
  matchCount: 2,
  severity,
  fix,
}
const base = { ...target, origin: 'unproven', sbomLink: 'matched' }
const value = { ...base, status: 'available', report }
function totals(n: number) {
  return {
    matchCount: n,
    severity: { ...severity, high: n, unknown: 0 },
    fix: { ...fix, fixed: n, unknown: 0 },
  }
}
it.each(['available', 'stale'])('requires incomplete coverage for %s counts', (status) => {
  for (const n of [0, 4096]) {
    const data = { ...report, packageCount: n, ...totals(n) }
    expect(decodeSummary({ ...value, status, report: data }, target)).toEqual({
      status,
      report: data,
    })
  }
  expect(
    decodeSummary({ ...value, status, report: { ...report, incomplete: false } }, target),
  ).toBe('unavailable')
})
it('distinguishes missing linkage from missing totals', () => {
  expect(decodeSummary({ ...base, status: 'unknown' }, target)).toBe('unknown')
  expect(decodeSummary({ ...base, status: 'unknown', sbomLink: 'unknown' }, target)).toBe(
    'unlinked',
  )
})
it.each(Object.keys(target))('requires exact %s', (field) => {
  expect(decodeSummary({ ...value, [field]: 'other' }, target)).toBe('unavailable')
})
it.each([
  { status: 'unknown' },
  { origin: 'verified' },
  { sbomLink: 'unknown' },
  { config: {} },
  { report: null },
  { report: undefined },
  { status: 'other' },
])('discards incompatible summaries %#', (delta) => {
  expect(decodeSummary({ ...value, ...delta }, target)).toBe('unavailable')
})
it.each([
  { fix: { ...fix, unknown: 0 } },
  { severity: { ...severity, high: 2 } },
  { severity: { ...severity, extra: 0 } },
  { fix: { fixed: 2 } },
  { severity: { ...severity, high: -1, unknown: 3 } },
  { packageCount: 0, incomplete: false },
  { packageCount: 0 },
  { packageCount: 4097 },
  totals(4097),
  { packageCount: 100001 },
  { packageCount: 1.1 },
  { matchCount: '2' },
  { incomplete: null },
  { databaseBuiltAt: '2025-01-01T00:00:00.123456790Z' },
  { observedAt: '2025-02-30T00:00:00Z' },
  { observedAt: '2999-01-01T00:00:00Z' },
  { databaseBuiltAt: null },
  { raw: {} },
])('rejects invalid totals, dates or extra fields %#', (delta) => {
  expect(decodeSummary({ ...value, report: { ...report, ...delta } }, target)).toBe('unavailable')
})

afterEach(() => vi.unstubAllGlobals())
it.each([201, 206, 400, 401, 403, 404, 409, 503])(
  'does not reuse a positive body on HTTP %i',
  async (status) => {
    const fetcher = vi.fn(async () => Response.json(value, { status }))
    vi.stubGlobal('fetch', fetcher)
    const result = await readSummary(target, new AbortController().signal)
    expect(result).toBe(status === 401 || status === 403 ? 'denied' : 'unavailable')
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher).toHaveBeenCalledWith(
      '/api/v1/store/candidates/jellyfin/evidence/main',
      expect.objectContaining({ cache: 'no-store', mode: 'same-origin', redirect: 'error' }),
    )
  },
)

it('keeps the inclusive 120-hour boundary at nanosecond precision', () => {
  const data = { ...report, databaseBuiltAt: '2024-12-27T00:00:00.123456789Z' }
  expect(decodeSummary({ ...value, report: data }, target)).toEqual({
    status: 'available',
    report: data,
  })
  const older = { ...data, databaseBuiltAt: '2024-12-27T00:00:00.123456788Z' }
  expect(decodeSummary({ ...value, report: older }, target)).toBe('unavailable')
  expect(decodeSummary({ ...value, status: 'stale', report: older }, target)).toEqual({
    status: 'stale',
    report: older,
  })
})

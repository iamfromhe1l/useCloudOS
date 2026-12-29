import { afterEach, expect, it, vi } from 'vitest'

import { decodePower, readPower } from './power'

const reading = { status: 'observed', flags: ['OL'], observedAt: '2026-02-01T12:00:00.123456789Z' }
const unknown = { status: 'unknown' }

it.each(['unknown', 'unsupported', 'stale', 'timeout', 'unavailable', 'error'])(
  'only accepts %s without previous data',
  (status) => {
    expect(decodePower({ status })).toEqual({ status })
    expect(decodePower({ ...reading, status })).toEqual(unknown)
  },
)
it.each([
  'OL RB LB CHRG',
  'OB LB DISCHRG',
  'OL BYPASS ALARM',
  'OL OFF FSD BYPASS DISCHRG',
  'OB ALARM OVER HB CAL BOOST',
  'OL TRIM RB',
])('retains independent %s indicators', (flags) => {
  const data = { ...reading, flags: flags.split(' ') }
  expect(decodePower(data)).toEqual(data)
})
it.each([
  'OL OB',
  'OL CHRG DISCHRG',
  'OL LB HB',
  'OB TRIM BOOST',
  'OB OB',
  'LB',
  'BYPASS OFF',
  'CAL',
  'WAIT',
  'OTHER OL',
  'ALARM ALARM',
  'ol',
  '',
])('rejects incompatible or unknown flags %s', (flags) => {
  expect(decodePower({ ...reading, flags: flags.split(' ') })).toEqual(unknown)
})
it('distinguishes absent, zero and bounded measurements', () => {
  expect(decodePower(reading)).toEqual(reading)
  for (const chargePercent of [0, 0.25, 100])
    for (const runtimeSeconds of [0, 1, 2678400]) {
      const data = { ...reading, chargePercent, runtimeSeconds }
      expect(decodePower(data)).toEqual(data)
    }
})
it.each([
  { flags: [] },
  { status: 'partial' },
  { flags: [1] },
  { flags: 'OL' },
  { observedAt: undefined },
  { observedAt: '2026-02-30T12:00:00Z' },
  { observedAt: '2026-01-01T24:00:00Z' },
  { observedAt: '2026-01-01T00:00:00+02:00' },
  { chargePercent: null },
  { chargePercent: 101 },
  { chargePercent: -1 },
  { chargePercent: NaN },
  { runtimeSeconds: 1.5 },
  { runtimeSeconds: 2678401 },
  { runtimeSeconds: -1 },
  { runtimeSeconds: '0' },
  { extra: true },
])('rejects invalid observations %#', (delta) => {
  expect(decodePower({ ...reading, ...delta })).toEqual(unknown)
})
afterEach(() => vi.unstubAllGlobals())
it.each([201, 206, 400, 401, 403, 503])('ignores observation in HTTP %i', async (status) => {
  const read = vi.fn(async () => Response.json(reading, { status }))
  vi.stubGlobal('fetch', read)
  expect(await readPower(new AbortController().signal)).toEqual({
    status: status === 401 || status === 403 ? 'denied' : 'error',
  })
  expect(read).toHaveBeenCalledTimes(1)
  expect(read).toHaveBeenCalledWith(
    '/api/v1/system/ups',
    expect.objectContaining({ mode: 'same-origin', cache: 'no-store', redirect: 'error' }),
  )
})

it('keeps independent warnings only when the input is unknown', () => {
  const alert = {
    ...reading,
    status: 'unknown',
    flags: ['OFF', 'RB', 'HB', 'BYPASS', 'FSD', 'ALARM', 'OVER'],
  }
  expect(decodePower(alert)).toEqual(alert)
  for (const delta of [
    { chargePercent: 0 },
    { runtimeSeconds: 0 },
    { observedAt: null },
    { extra: true },
    ...['', 'OL', 'OB', 'LB HB', 'LB LB', 'RB CHRG', 'CAL', 'BOOST', 'WAIT'].map((s) => ({
      flags: s.split(' '),
    })),
  ])
    expect(decodePower({ ...alert, ...delta })).toEqual(unknown)
})

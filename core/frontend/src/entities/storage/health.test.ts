import { expect, it } from 'vitest'

import { diskReading } from './health'

const observed_at = '2026-12-29T09:30:00.123456789Z'
const passed = { status: 'passed', current_verdict: 'passed', observed_at }
const failed = { status: 'partial', current_verdict: 'failed', observed_at }
const disk = { kind: 'disk', mount: 'unknown', model: 'Reported SSD', name: 'sda', health: passed }
const inventory = { partial: false, truncated: false, devices: [disk] }
function read(health: unknown, partial = false) {
  return diskReading({ ...inventory, partial, devices: [{ ...disk, health }] }, 'sda').health
}
it.each(['passed', 'failed'])(
  'keeps %s independent of previous warnings and temperature',
  (status) => {
    for (const history_warning of [true, undefined]) {
      for (const temperature_c of [-128, 0, 37, 254, undefined]) {
        expect(
          read({ status, current_verdict: status, observed_at, temperature_c, history_warning }),
        ).toEqual({ status, observed_at, temperature_c, history_warning })
      }
    }
  },
)
it('preserves confirmed failure on incomplete diagnostics only with complete inventory', () => {
  expect(read(failed)).toEqual({ status: 'partial', observed_at })
  for (const delta of [{ temperature_c: 0 }, { history_warning: true }, { history_warning: false }])
    expect(() => read({ ...failed, ...delta })).toThrow()
  for (const temperature_c of [-129, 255])
    expect(read({ ...passed, temperature_c })).toEqual({ status: 'passed', observed_at })
  expect(() => read(failed, true)).toThrow()
  expect(() => read({ ...failed, current_verdict: 'passed' })).toThrow()
  expect(() => read({ status: 'partial', current_verdict: 'failed' })).toThrow()
  expect(read({ status: 'partial' }, true)).toEqual({ status: 'partial' })
})
it.each(['unknown', 'partial', 'timeout', 'denied', 'unavailable', 'stale', 'unsupported'])(
  'allows no verdict, date or details with %s',
  (status) => {
    expect(read({ status })).toEqual({ status })
    for (const extra of [
      { current_verdict: 'passed' },
      { observed_at },
      { temperature_c: 0 },
      { history_warning: false },
    ]) {
      expect(() => read({ status, ...extra })).toThrow()
    }
  },
)
it('requires an explicit timestamped standby without verdict', () => {
  expect(read({ status: 'standby', observed_at })).toEqual({ status: 'standby', observed_at })
  for (const health of [
    { status: 'standby' },
    { ...passed, status: 'standby' },
    { status: 'standby', observed_at, temperature_c: 24 },
  ])
    expect(() => read(health)).toThrow()
})
it('rejects bad data, mixed identity and ambiguous inventory', () => {
  for (const data of [
    null,
    {},
    { ...inventory, partial: true },
    { ...inventory, truncated: true },
    { ...inventory, serial: 'raw' },
    ...[
      [],
      [disk, disk],
      [disk, { ...disk, name: 'sdb' }],
      [{ ...disk, name: 'sdb' }],
      [{ ...disk, kind: 'partition' }],
      [{ ...disk, kind: 'virtual' }],
      [{ ...disk, serial: 'raw' }],
      [{ ...disk, health: undefined }],
      [{ ...disk, parent: 'sdb' }],
    ].map((devices) => ({ ...inventory, devices })),
  ])
    expect(() => diskReading(data, 'sda')).toThrow()
  for (const delta of [
    { current_verdict: 'failed' },
    { status: 'failed' },
    { command: 'raw' },
    { temperature_c: null },
    { temperature_c: 3.1 },
    { history_warning: 'true' },
    { history_warning: false },
    ...['', '2026-02-29T00:00:00Z', '2026-12-29T09:30:00+00:00', '0001-01-01T00:00:00Z'].map(
      (observed_at) => ({ observed_at }),
    ),
  ])
    expect(() => read({ ...passed, ...delta })).toThrow()
})
it('projects a new inventory without retaining per-disk health in the query', () => {
  const result = diskReading(inventory, 'sda')
  expect(result.inventory.devices).toEqual([
    { kind: 'disk', mount: 'unknown', model: 'Reported SSD', name: 'sda' },
  ])
  expect(inventory.devices[0]?.health).toEqual(passed)
})

it('rejects every observation on a disk with backing devices in this snapshot', () => {
  const check = (health: object, backing = { sda: ['sdb'], sdb: [] as string[] }) =>
    diskReading(
      {
        ...inventory,
        backing,
        devices: [
          { ...disk, health },
          { kind: 'disk', name: 'sdb', mount: 'unknown' },
        ],
      },
      'sda',
    ).health
  for (const health of [
    passed,
    failed,
    { ...failed, status: 'failed' },
    { status: 'standby', observed_at },
  ])
    expect(() => check(health)).toThrow()
  for (const status of ['unknown', 'stale', 'partial', 'unsupported'])
    expect(check({ status })).toEqual({ status })
  expect(check(passed, { sda: [], sdb: ['sda'] }).status).toBe('passed')
})

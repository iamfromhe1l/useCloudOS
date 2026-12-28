import { expect, it } from 'vitest'

import { activityRows } from './activity'

const rate = { read_bps: 0, write_bps: 2048, milliseconds: 1000 }
const disk = { name: 'dm-0', rate }
it('keeps idle and unknown separate', () => {
  const devices = [disk, { name: 'sda1', rate: null }]
  expect(activityRows({ devices })).toEqual(devices)
})
it('rejects invalid and ambiguous samples', () => {
  for (const devices of [
    [],
    [disk, disk],
    Array.from({ length: 129 }, (_, i) => ({ ...disk, name: 'd' + i })),
    [{ ...disk, name: '/dev/sda' }],
  ])
    expect(() => activityRows({ devices })).toThrow()
  for (const invalid of [
    { read_bps: -1 },
    { write_bps: 2 ** 53 },
    { read_bps: 1.2 },
    { milliseconds: 999 },
    { milliseconds: 2001 },
  ])
    expect(() => activityRows({ devices: [{ ...disk, rate: { ...rate, ...invalid } }] })).toThrow()
})

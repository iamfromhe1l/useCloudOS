import { expect, it } from 'vitest'

import { activityRows, activitySample } from './activity'
import type { Inventory } from './devices'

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

const graph: Inventory = {
  partial: false,
  truncated: false,
  root_mount_relation: 'different',
  devices: [
    { name: 'sda', kind: 'disk', mount: 'not-observed' },
    { name: 'sda1', kind: 'partition', parent: 'sda', system_mount: true, mount: 'read-only' },
    { name: 'dm-0', kind: 'virtual', mount: 'read-write', data_mount: true },
  ],
  backing: { sda: [], 'dm-0': ['sda1', 'sda'] },
}
const devices = graph.devices
  .map(({ name }) => ({ name, rate: name === 'sda1' ? null : rate }))
  .reverse()
it('keeps overlapping layers distinct and each shared row once in mount order', () => {
  const result = activitySample({ devices, inventory: graph })
  expect(result.locations?.system.map((r) => r.name)).toEqual(['sda1', 'sda'])
  expect(result.locations?.data.map((r) => r.name)).toEqual(['dm-0', 'sda', 'sda1'])
  expect(result.locations?.data.map((r) => r.shared)).toEqual([false, true, true])
  expect(result.locations?.data[2]?.rate).toBeNull()
  expect(result.locations?.data[1]?.rate).toEqual(rate)
})
it('shows identical root and bind mappings without summing device rates', () => {
  for (const same of [true, false]) {
    const inventory: Inventory = {
      ...graph,
      root_mount_relation: same ? 'same' : 'different',
      devices: graph.devices.map((d) => ({ ...d, data_mount: !same && !!d.system_mount })),
    }
    const result = activitySample({ devices, inventory })
    expect(result.locations?.system).toHaveLength(2)
    expect(result.locations?.data).toEqual(result.locations?.system)
  }
})
it('retains unscoped observations only on missing or ambiguous topology', () => {
  for (const inventory of [
    undefined,
    { ...graph, partial: true },
    { ...graph, truncated: true },
    { ...graph, devices: [...graph.devices, graph.devices[0]!] },
    { ...graph, backing: { sda: [], 'dm-0': [] } },
    { ...graph, devices: graph.devices.map((d) => ({ ...d, system_mount: true })) },
  ]) {
    expect(activitySample({ devices, inventory })).toEqual({ rows: devices })
  }
  expect(activitySample({ devices: devices.slice(1), inventory: graph }).locations).toBeUndefined()
  expect(
    activitySample({ devices: [disk, { name: 'sdb', rate }, devices[2]!], inventory: graph })
      .locations,
  ).toBeUndefined()
})

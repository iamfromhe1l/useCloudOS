import { expect, it } from 'vitest'

import type { Inventory } from './devices'
import { deviceLinks } from './topology'

const reading: Inventory = {
  partial: false,
  truncated: false,
  devices: [
    { name: 'sda', kind: 'disk', mount: 'read-only' },
    { name: 'sda1', kind: 'partition', parent: 'sda', mount: 'not-observed' },
    { name: 'md0', kind: 'virtual', mount: 'read-write' },
  ],
  backing: { md0: ['sda1'], sda: [] },
}
it('distinguishes a stack from a confirmed empty reading', () => {
  expect(deviceLinks(reading, false)).toEqual([{ name: 'md0', sources: ['sda1'] }])
  expect(deviceLinks({ ...reading, backing: { sda: [], md0: [] } }, false)).toEqual([])
})
it('suppresses incomplete, stale, oversized or cyclic observations', () => {
  expect(deviceLinks(reading, true)).toBeUndefined()
  expect(deviceLinks({ ...reading, partial: true }, false)).toBeUndefined()
  for (const backing of [
    undefined,
    {},
    { md0: ['sda1'] },
    { sda: ['md0'], md0: ['sda1'] },
    { sda: [], md0: ['md0'] },
    { sda: [], md0: ['missing'] },
    { sda: [], md0: ['sda', 'sda'] },
    { sda: [], md0: 'sda1' },
  ]) {
    expect(deviceLinks({ ...reading, backing } as Inventory, false)).toBeUndefined()
  }
  const devices = Array.from({ length: 24 }, (_, i) => ({
    name: 'd' + i,
    kind: 'disk' as const,
    mount: 'unknown' as const,
  }))
  const backing = Object.fromEntries(
    devices.map((d, i) => [d.name, devices.slice(0, i).map((x) => x.name)]),
  )
  expect(deviceLinks({ ...reading, devices, backing }, false)).toBeUndefined()
})

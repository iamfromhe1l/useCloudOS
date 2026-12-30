import { expect, it } from 'vitest'

import { backingPaths } from './backing'
import type { Inventory, StorageDevice } from './devices'
import { placement } from './placement'
import { deviceLinks } from './topology'

const disk = (name: string): StorageDevice => ({ name, kind: 'disk', mount: 'not-observed' })
const layer = (name: string): StorageDevice => ({ ...disk(name), kind: 'virtual' })
const part = (name: string, parent: string): StorageDevice => ({
  ...disk(name),
  kind: 'partition',
  parent,
})
const system: StorageDevice = { ...part('sda1', 'sda'), mount: 'read-only', system_mount: true }
const data: StorageDevice = { ...layer('dm-0'), data_mount: true, mount: 'read-write' }
const devices = [system, data, part('sda2', 'sda'), disk('sda'), disk('sdb'), layer('md0')]
const backing = { sda: [], sdb: [], md0: ['sdb', 'sda2'], 'dm-0': ['md0'] }
const inventory: Inventory = {
  devices,
  backing,
  partial: false,
  truncated: false,
  root_mount_relation: 'different',
}
const read = (override: Partial<Inventory> = {}) =>
  backingPaths({ ...inventory, ...override }, false)

it('relates two mounts across layers without changing direct placement or mutating input', () => {
  const result = read()
  expect(result).toMatchObject({
    complete: true,
    common: ['sda'],
    system: { disks: ['sda'] },
    data: {
      disks: ['sda', 'sdb'],
      chain: ['dm-0', 'md0', 'sda2', 'sda'],
    },
  })
  expect(placement(inventory, false).relation).toBe('virtual')
  expect(backing.md0).toEqual(['sdb', 'sda2'])
  expect(
    read({ devices: [...devices].reverse(), backing: { ...backing, md0: ['sda2', 'sdb'] } }),
  ).toEqual(result)
})
it('keeps inherited and multiple mounts distinct from physical overlap', () => {
  const rest = devices.filter((d) => d !== data)
  const links = { sda: [], sdb: [], md0: [] }
  for (const inherited of [true, false]) {
    const input: Inventory = {
      ...inventory,
      devices: rest.map((d) => (d === system ? { ...d, data_mount: !inherited } : d)),
      root_mount_relation: inherited ? 'same' : 'different',
      backing: links,
    }
    expect(placement(input, false).relation).toBe(inherited ? 'same' : 'sharedDevice')
    expect(read(input)?.common).toEqual(['sda'])
  }
})
it('only counts terminal disks and allows partitions on virtual parents', () => {
  expect(read({ backing: { ...backing, md0: ['sdb'] } })).toMatchObject({
    common: [],
    complete: true,
  })
  expect(
    read({
      devices: [...devices, part('md0p1', 'md0')],
      backing: { ...backing, 'dm-0': ['md0p1'], sda: ['sdb'] },
    }),
  ).toMatchObject({ common: ['sdb'], data: { disks: ['sdb'] } })
})
it('marks mixed or entirely unresolved stacks incomplete, even with a known common leaf', () => {
  for (const sources of [[], ['sda'], ['sdb']]) {
    const result = read({
      devices: [...devices, layer('loop0')],
      backing: { ...backing, loop0: [], md0: [...sources, 'loop0'] },
    })
    expect(result).toMatchObject({
      complete: false,
      common: sources.includes('sda') ? ['sda'] : [],
      data: { unresolved: ['loop0'], disks: sources },
    })
  }
})
it('rejects ambiguous mounts, stale, missing, invalid and cyclic topology', () => {
  expect(backingPaths(inventory, true)).toBeUndefined()
  for (const override of [
    { partial: true },
    { partial: true, truncated: true },
    { backing: undefined },
    { backing: { sda: [] } },
    { backing: { ...backing, sda: ['sda1'] } },
    { backing: { ...backing, md0: ['missing'] } },
    { devices: [...devices, { ...system, name: 'other' }] },
    { devices: devices.map((d) => (d === data ? { ...d, data_mount: false } : d)) },
    { devices: [...devices, part('broken', 'missing')] },
  ])
    expect(read(override)).toBeUndefined()
})
it('visits a 60-layer diamond DAG once per node and bounds backing edges separately from partitions', () => {
  const layers = Array.from({ length: 60 }, (_, i) => [layer('a' + i), layer('b' + i)])
  const links: Record<string, string[]> = { sda: [], 'dm-0': ['a0', 'b0'] }
  layers.forEach((pair, i) => {
    for (const d of pair) links[d.name] = layers[i + 1]?.map((n) => n.name) ?? ['sda']
  })
  const nodes = [system, data, disk('sda'), ...layers.flat(), layer('extra')]
  const graph = {
    ...inventory,
    devices: nodes,
    backing: {
      ...links,
      extra: layers
        .flat()
        .slice(0, 15)
        .map((d) => d.name),
    },
  }
  const result = read(graph)
  expect(result?.data.chain).toHaveLength(62)
  expect(result?.common).toEqual(['sda'])
  graph.backing.extra.push('sda')
  expect(deviceLinks(graph, false)).toBeDefined()
  expect(read(graph)?.common).toEqual(['sda'])
  graph.backing.extra.push('sda1')
  expect(read(graph)).toBeUndefined()
})

it('intersects only observed leaves when both stacks fan out and converge', () => {
  const devices = [
    { ...layer('sys'), mount: 'mixed' as const, system_mount: true },
    data,
    ...['a', 'b', 'c', 'd', 'e'].map(disk),
  ]
  const result = read({
    devices,
    backing: {
      sys: ['e', 'b', 'd', 'a'],
      'dm-0': ['c', 'b', 'a', 'e'],
      a: [],
      b: [],
      c: [],
      d: [],
      e: [],
    },
  })
  expect(result).toMatchObject({
    complete: true,
    common: ['a', 'b', 'e'],
    system: { disks: ['a', 'b', 'd', 'e'] },
    data: { disks: ['a', 'b', 'c', 'e'] },
  })
})
it('allows 128 devices but rejects a 129th even with all backing keys present', () => {
  const devices = [
    system,
    data,
    disk('sda'),
    ...Array.from({ length: 125 }, (_, i) => disk('extra' + i)),
  ]
  const backing = Object.fromEntries(
    devices.slice(1).map((d) => [d.name, d === data ? ['sda'] : []]),
  )
  expect(read({ devices, backing })?.common).toEqual(['sda'])
  expect(
    read({ devices: [...devices, disk('last')], backing: { ...backing, last: [] } }),
  ).toBeUndefined()
})

it('chooses a shortest route and never treats a model match as shared hardware', () => {
  const result = read({ backing: { ...backing, 'dm-0': ['md0', 'sda'] } })
  expect(result?.data.chain).toEqual(['dm-0', 'sda'])
  expect(
    read({
      devices: devices.map((d) => ({ ...d, model: 'Same SSD' })),
      backing: { ...backing, md0: ['sdb'] },
    })?.common,
  ).toEqual([])
  expect(read({ backing: { ...backing, md0: ['sda', 'sda'] } })).toBeUndefined()
  expect(read({ root_mount_relation: 'unknown' })).toBeUndefined()
})

it('offers a single choice per observed disk with a path to that disk, not the default example', () => {
  expect(read()?.locations).toEqual([
    { name: 'sda', system: ['sda1', 'sda'], data: ['dm-0', 'md0', 'sda2', 'sda'] },
    { name: 'sdb', data: ['dm-0', 'md0', 'sdb'] },
  ])
  const both = read({
    devices: devices.filter((d) => d !== data),
    backing: { sda: [], sdb: [], md0: [] },
    root_mount_relation: 'same',
  })
  expect(both?.locations).toEqual([{ name: 'sda', system: ['sda1', 'sda'], data: ['sda1', 'sda'] }])
  expect(read({ backing: { ...backing, md0: ['sda2', 'sda'] } })?.locations).toEqual([
    { name: 'sda', system: ['sda1', 'sda'], data: ['dm-0', 'md0', 'sda'] },
  ])
})

it('does not offer unresolved virtual leaves or disks outside the observed paths', () => {
  const mixed = read({ backing: { ...backing, md0: [] } })
  expect(mixed?.complete).toBe(false)
  expect(mixed?.locations).toEqual([{ name: 'sda', system: ['sda1', 'sda'] }])
  expect(read({ backing: { ...backing, md0: ['sdb'] } })?.locations).toEqual([
    { name: 'sda', system: ['sda1', 'sda'] },
    { name: 'sdb', data: ['dm-0', 'md0', 'sdb'] },
  ])
})

import { describe, expect, it } from 'vitest'

import type { Inventory, StorageDevice } from './devices'
import { placement } from './placement'

const root: StorageDevice = { name: 'sda', kind: 'disk', mount: 'read-only', system_mount: true }
const data: StorageDevice = {
  name: 'sda2',
  kind: 'partition',
  parent: 'sda',
  mount: 'read-write',
  data_mount: true,
}
const separate: StorageDevice = { name: 'sdb', kind: 'disk', mount: 'read-write', data_mount: true }
function read(devices: StorageDevice[], input: Partial<Inventory> = {}, stale = false) {
  return placement(
    { partial: false, truncated: false, root_mount_relation: 'different', devices, ...input },
    stale,
  )
}

describe('Placement within one inventory reading', () => {
  it('distinguishes inherited mount, bind, siblings and distinct reported disks', () => {
    expect(read([root], { root_mount_relation: 'same' })).toMatchObject({
      relation: 'same',
      data: { device: root },
    })
    expect(read([{ ...root, data_mount: true }]).relation).toBe('sharedDevice')
    expect(read([root, data]).relation).toBe('sharedDisk')
    expect(
      read([
        { ...root, system_mount: false },
        { ...data, name: 'sda1', system_mount: true, data_mount: false },
        data,
      ]).relation,
    ).toBe('sharedDisk')
    expect(read([root, separate]).relation).toBe('distinct')
  })
  it.each(['dm-0', 'md0', 'loop0'])('does not infer hardware under %s', (name) => {
    expect(read([root, { ...separate, kind: 'virtual', name }]).relation).toBe('virtual')
    expect(
      read([
        { ...root, kind: 'virtual', name, system_mount: false },
        { ...data, parent: name },
      ]).relation,
    ).toBe('virtual')
  })
  it('does not infer parentage from names or incomplete mount observations', () => {
    for (const result of [
      read([root]),
      read([root, { ...data, parent: undefined }]),
      read([root, { ...data, parent: 'missing' }]),
      read([root, separate, data]),
      read([root, { ...separate, mount: 'not-observed' }]),
      read([root, separate], { root_mount_relation: 'same' }),
      read([root, separate], { root_mount_relation: undefined }),
      read([root, separate], { root_mount_relation: 'unknown' }),
      read([root, separate], { partial: true }),
      read([root, separate], { truncated: true }),
      read([root, separate], {}, true),
    ])
      expect(result.relation).toBe('unknown')
  })
})

import type { Inventory, StorageDevice } from './devices'

type Location = { device: StorageDevice; disk?: StorageDevice }
type Comparison = {
  relation: 'same' | 'sharedDevice' | 'sharedDisk' | 'distinct' | 'unknown' | 'virtual'
  system?: Location
  data?: Location
}

function locate(device: StorageDevice | undefined, devices: StorageDevice[]): Location | undefined {
  if (!device || device.mount === 'unknown' || device.mount === 'not-observed') return
  if (device.kind === 'disk') return { device, disk: device }
  if (device.kind === 'virtual') return { device }
  if (device.kind !== 'partition') return
  const disk = devices.find((d) => d.name === device.parent)
  if (disk?.kind === 'disk' || disk?.kind === 'virtual') return { device, disk }
  return { device }
}

// Compare only one completed observation. Capacity has a separate refresh cycle.
export function placement(reading: Inventory, stale: boolean): Comparison {
  const { devices, partial, truncated, root_mount_relation: relation } = reading
  if (stale || partial || truncated || (relation !== 'same' && relation !== 'different'))
    return { relation: 'unknown' }
  const roots = devices.filter((d) => d.system_mount)
  const targets = devices.filter((d) => d.data_mount)
  if (roots.length > 1 || targets.length > 1) return { relation: 'unknown' }
  const system = locate(roots[0], devices)
  // An inherited mount doesn't have a separate /data mountinfo entry.
  if (relation === 'same')
    return targets.length ? { relation: 'unknown' } : { relation: 'same', system, data: system }
  const data = locate(targets[0], devices)
  const pair = { system, data }
  if (
    [system, data].some(
      (location) => location?.device.kind === 'virtual' || location?.disk?.kind === 'virtual',
    )
  )
    return { ...pair, relation: 'virtual' }
  if (!system?.disk || !data?.disk) return { ...pair, relation: 'unknown' }
  if (system.device === data.device) return { ...pair, relation: 'sharedDevice' }
  return { ...pair, relation: system.disk === data.disk ? 'sharedDisk' : 'distinct' }
}

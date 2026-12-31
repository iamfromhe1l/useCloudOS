import { type Inventory, type StorageDevice, validInventory } from './devices'
import { placement } from './placement'
import { deviceLinks } from './topology'

// Each mount visits a device once. The first predecessor gives a shortest
// route even when a device occurs in many branches of a diamond.
function trace(
  devices: Map<string, StorageDevice>,
  backing: Record<string, string[]>,
  root: string,
) {
  const previous = new Map<string, string | undefined>([[root, undefined]])
  const disks: string[] = []
  const unresolved: string[] = []
  for (const name of previous.keys()) {
    const device = devices.get(name)!
    const sources = device.kind === 'partition' ? [device.parent!] : backing[name]!
    if (!sources.length) {
      if (device.kind === 'disk') disks.push(name)
      else unresolved.push(name)
    }
    for (const source of [...sources].sort()) if (!previous.has(source)) previous.set(source, name)
  }
  return { root, disks: disks.sort(), unresolved: unresolved.sort(), previous }
}

function summarize(
  { root, disks, unresolved, previous }: ReturnType<typeof trace>,
  shared?: string,
) {
  const chain: string[] = []
  let node: string | undefined = shared ?? disks[0] ?? unresolved[0]
  while (node !== undefined) {
    chain.push(node)
    node = previous.get(node)
  }
  return { root, chain: chain.reverse(), disks, unresolved }
}

export function backingPaths(reading: Inventory, stale: boolean) {
  // deviceLinks checks the entire reading, including all parent links and
  // cycles, before either mount is traced. Never join separate readings.
  if (stale || !validInventory(reading) || !reading.backing || !deviceLinks(reading, stale)) return
  const { system, data } = placement(reading, stale)
  if (!system || !data) return
  const devices = new Map(reading.devices.map((d) => [d.name, d]))
  const left = trace(devices, reading.backing, system.device.name)
  const right =
    system.device === data.device ? left : trace(devices, reading.backing, data.device.name)
  const disks = new Set(right.disks)
  const common = left.disks.filter((d) => disks.has(d))
  return {
    layers: { system: [...left.previous.keys()], data: [...right.previous.keys()] },
    system: summarize(left, common[0]),
    data: summarize(right, common[0]),
    common,
    locations: Array.from(new Set([...left.disks, ...right.disks]), (name) => ({
      name,
      system: left.previous.has(name) ? summarize(left, name).chain : undefined,
      data: right.previous.has(name) ? summarize(right, name).chain : undefined,
    })),
    complete: !left.unresolved.length && !right.unresolved.length,
  }
}

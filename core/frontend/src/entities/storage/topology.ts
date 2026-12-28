import type { Inventory } from './devices'

// Accept only a complete, bounded graph from this reading, including parent
// links in cycle detection. An absent map is an older or incomplete response.
export function deviceLinks({ backing, devices, partial, truncated }: Inventory, stale: boolean) {
  if (
    stale ||
    partial ||
    truncated ||
    !backing ||
    typeof backing !== 'object' ||
    Array.isArray(backing) ||
    devices.length > 128
  )
    return
  const names = new Map(devices.map((d) => [d.name, d.kind]))
  if (
    names.size !== devices.length ||
    Object.keys(backing).length !== devices.filter((d) => d.kind !== 'partition').length
  )
    return
  const edges = new Map<string, string[]>()
  const rows: { name: string; sources: string[] }[] = []
  let remaining = 256
  for (const d of devices) {
    if (d.kind === 'unknown') return
    if (d.kind === 'partition') {
      if (!d.parent || !['disk', 'virtual'].includes(names.get(d.parent) ?? '')) return
      edges.set(d.name, [d.parent])
      continue
    }
    if (d.parent !== undefined || !Object.hasOwn(backing, d.name)) return
    const sources = backing[d.name]
    if (
      !Array.isArray(sources) ||
      sources.length > remaining ||
      sources.some((n) => !names.has(n)) ||
      new Set(sources).size !== sources.length
    )
      return
    remaining -= sources.length
    edges.set(d.name, sources)
    if (sources.length) rows.push({ name: d.name, sources })
  }
  const pending = new Set<string>()
  const complete = new Set<string>()
  function visit(name: string): boolean {
    if (complete.has(name)) return true
    if (pending.has(name)) return false
    pending.add(name)
    if (!edges.get(name)?.every(visit)) return false
    pending.delete(name)
    complete.add(name)
    return true
  }
  if (devices.every((d) => visit(d.name))) return rows
}

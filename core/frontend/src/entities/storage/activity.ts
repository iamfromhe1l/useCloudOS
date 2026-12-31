import { request } from '@/shared/api'

import { backingPaths } from './backing'
import type { Inventory } from './devices'
export type ActivityRow = {
  name: string
  rate: null | { milliseconds: number; read_bps: number; write_bps: number }
}

export function activityRows(input: { devices: ActivityRow[] }) {
  const rows = input?.devices
  if (!Array.isArray(rows) || !rows.length || rows.length > 128) throw new Error('Activity unknown')
  const seen = new Set<string>()
  for (const row of rows) {
    const name = row?.name
    if (
      typeof name !== 'string' ||
      !/^[a-zA-Z0-9][a-zA-Z0-9_.+-]{0,62}$/.test(name) ||
      seen.has(name)
    )
      throw new Error('Invalid device')
    seen.add(name)
    const r = row.rate
    if (r === null) continue
    if (
      !r ||
      !Number.isInteger(r.milliseconds) ||
      r.milliseconds < 1000 ||
      r.milliseconds > 2000 ||
      ![r.read_bps, r.write_bps].every((v) => Number.isSafeInteger(v) && v >= 0)
    )
      throw new Error('Invalid measurement')
  }
  return rows
}

// Only correlate counters with topology bracketed by the same measurement.
// A separate devices GET (even with identical names) cannot identify a sample.
export function activitySample(input: { devices: ActivityRow[]; inventory?: Inventory }) {
  const rows = activityRows(input)
  const topology = input.inventory && backingPaths(input.inventory, false)
  if (!topology?.complete || !input.inventory) return { rows }
  const devices = new Map(input.inventory.devices.map((d) => [d.name, d]))
  if (devices.size !== rows.length || rows.some((r) => !devices.has(r.name))) return { rows }
  const byName = new Map(rows.map((row) => [row.name, row]))
  function location(key: 'system' | 'data') {
    const shared = new Set(topology!.layers[key === 'system' ? 'data' : 'system'])
    return topology!.layers[key].map((name) => ({
      ...byName.get(name)!,
      kind: devices.get(name)!.kind,
      shared: shared.has(name),
    }))
  }
  return { rows, locations: { system: location('system'), data: location('data') } }
}

export async function measureActivity(signal: AbortSignal) {
  return activitySample(
    await request<{ devices: ActivityRow[]; inventory?: Inventory }>('/api/v1/storage/activity', {
      signal,
      cache: 'no-store',
    }),
  )
}

import { request } from '@/shared/api'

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

export async function measureActivity(signal: AbortSignal) {
  return activityRows(
    await request<{ devices: ActivityRow[] }>('/api/v1/storage/activity', {
      signal,
      cache: 'no-store',
    }),
  )
}

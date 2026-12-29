import { request } from '@/shared/api'

import { type Inventory, validInventory } from './devices'

const unavailable = [
  'unknown',
  'partial',
  'stale',
  'denied',
  'unsupported',
  'timeout',
  'unavailable',
] as const
type Health =
  | { status: (typeof unavailable)[number] }
  | { status: 'standby'; observed_at: string }
  | {
      status: 'passed' | 'failed' | 'partial'
      observed_at: string
      history_warning?: true
      temperature_c?: number
    }

function invalid(): never {
  throw new Error('Invalid health reading')
}
function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
function only(value: Record<string, unknown>, fields: string[]) {
  return Object.keys(value).every((key) => fields.includes(key))
}
function time(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,9})?Z$/.test(value) ||
    value.startsWith('0000-') ||
    value.startsWith('0001-01-01T00:00:00')
  )
    return false
  const date = new Date(value)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 19) === value.slice(0, 19)
}
function decode(value: unknown, partial: boolean): Health {
  if (!object(value)) return invalid()
  const { status, observed_at, current_verdict, temperature_c, history_warning } = value
  if (partial && status !== 'partial' && status !== 'unknown') return invalid()
  for (const state of unavailable)
    if (status === state && only(value, ['status'])) return { status: state }
  if (partial || !time(observed_at)) return invalid()
  if (status === 'partial' && !only(value, ['status', 'current_verdict', 'observed_at']))
    return invalid()
  if (status === 'standby' && only(value, ['status', 'observed_at'])) return { status, observed_at }
  if (
    (status !== 'passed' && status !== 'failed' && status !== 'partial') ||
    current_verdict !== (status === 'passed' ? 'passed' : 'failed') ||
    !only(value, [
      'status',
      'observed_at',
      'temperature_c',
      'history_warning',
      'current_verdict',
    ]) ||
    (temperature_c !== undefined &&
      (typeof temperature_c !== 'number' || !Number.isSafeInteger(temperature_c))) ||
    (history_warning !== undefined && history_warning !== true)
  )
    return invalid()
  return {
    status,
    observed_at,
    temperature_c:
      temperature_c !== undefined && temperature_c >= -128 && temperature_c <= 254
        ? temperature_c
        : undefined,
    history_warning,
  }
}

// The kernel name is a request selector, never a persistent identity. Project
// display fields only from the disk carrying health in this single response.
export function diskReading(value: unknown, name: string) {
  if (
    !object(value) ||
    !only(value, ['devices', 'partial', 'truncated', 'backing', 'root_mount_relation']) ||
    !validInventory(value) ||
    !Array.isArray(value.devices)
  )
    return invalid()
  if (
    value.root_mount_relation !== undefined &&
    !['same', 'different', 'unknown'].some((r) => r === value.root_mount_relation)
  )
    return invalid()
  if (
    value.backing !== undefined &&
    (!object(value.backing) ||
      Object.values(value.backing).some(
        (links) => !Array.isArray(links) || links.some((n) => typeof n !== 'string'),
      ))
  )
    return invalid()
  const rows: Record<string, unknown>[] = []
  for (const device of value.devices as unknown[]) {
    if (
      !object(device) ||
      !only(device, [
        'name',
        'model',
        'transport',
        'size_bytes',
        'kind',
        'mount',
        'removable',
        'system_mount',
        'data_mount',
        'parent',
        'health',
      ])
    )
      return invalid()
    if (typeof device.model === 'string' && !/^[ -~]+$/.test(device.model)) return invalid()
    if ('health' in device) rows.push(device)
  }
  const disk = rows[0]
  if (
    rows.length !== 1 ||
    !disk ||
    disk.kind !== 'disk' ||
    disk.name !== name ||
    disk.parent !== undefined
  )
    return invalid()
  // A new observation replaces the entire device list, including topology.
  const snapshot = value as unknown as Inventory
  const health = decode(disk.health, value.partial === true)
  // The collector skips stacked targets, including standby observations.
  const links = snapshot.backing?.[name]
  if ('observed_at' in health && Array.isArray(links) && links.length > 0) return invalid()
  const inventory: Inventory = {
    ...snapshot,
    devices: snapshot.devices.map((device) => {
      const clean = { ...device }
      if ('health' in clean) delete clean.health
      return clean
    }),
  }
  return {
    inventory,
    name: disk.name,
    model: typeof disk.model === 'string' ? disk.model : undefined,
    health,
  }
}
export async function readDiskHealth(name: string, signal: AbortSignal) {
  const data = await request<unknown>(
    '/api/v1/storage/devices/health?' + new URLSearchParams({ device: name }),
    { signal, cache: 'no-store', credentials: 'same-origin', redirect: 'error' },
  )
  return diskReading(data, name)
}

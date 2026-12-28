import { isInvalidDestination } from '@/shared/upload-path'

const reasons = ['limit', 'timeout', 'changed', 'unsupported', 'unavailable'] as const
export type Reason = (typeof reasons)[number]
export type Totals = {
  bytes: number
  files: number
  folders: number
  largest: { name: string; bytes: number }[]
}
function exact(value: unknown, keys: string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
  )
}
function count(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
}
export function safeFolder(path: string, hidden: boolean) {
  return (
    !isInvalidDestination(path) &&
    !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(path) &&
    (hidden || !path.split('/').some((part) => part.startsWith('.')))
  )
}
export function decodeUsage(data: unknown, path: string, hidden: boolean): Totals | Reason {
  if (!safeFolder(path, hidden)) return 'unavailable'
  if (
    exact(data, ['path', 'hidden', 'complete', 'reason']) &&
    data.path === path &&
    data.hidden === hidden &&
    data.complete === false
  )
    return reasons.find((r) => r === data.reason) ?? 'unavailable'
  if (
    !exact(data, ['path', 'hidden', 'complete', 'totals']) ||
    data.path !== path ||
    data.hidden !== hidden ||
    data.complete !== true
  )
    return 'unavailable'
  const t = data.totals
  if (
    !exact(t, ['bytes', 'files', 'folders', 'largest']) ||
    !count(t.bytes) ||
    !count(t.files) ||
    !count(t.folders) ||
    t.files + t.folders > 10000 ||
    (!t.files && t.bytes !== 0) ||
    !Array.isArray(t.largest) ||
    t.largest.length > Math.min(5, t.folders) ||
    (!t.largest.length && t.folders > 0)
  )
    return 'unavailable'
  const largest: Totals['largest'] = []
  let remaining = t.bytes
  let previous = t.bytes
  for (const item of t.largest) {
    if (
      !exact(item, ['name', 'bytes']) ||
      typeof item.name !== 'string' ||
      item.name.includes('/') ||
      !safeFolder(path + '/' + item.name, hidden) ||
      largest.some((row) => row.name === item.name) ||
      !count(item.bytes) ||
      item.bytes > remaining ||
      item.bytes > previous
    )
      return 'unavailable'
    remaining -= item.bytes
    previous = item.bytes
    largest.push({ name: item.name, bytes: item.bytes })
  }
  return { bytes: t.bytes, files: t.files, folders: t.folders, largest }
}

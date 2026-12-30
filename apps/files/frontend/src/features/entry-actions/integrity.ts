import type { FileEntry } from '@/entities/file-entry'

import { readEntryReport } from './entry-report'
import { safeFolder } from './folder-usage'

export const maximum = 128 * 1024 * 1024

export function integrityQuery(entry: FileEntry, hidden: boolean) {
  const { path, size, modifiedAt } = entry
  if (
    entry.kind !== 'file' ||
    !safeFolder(path, hidden) ||
    !Number.isSafeInteger(size) ||
    size < 0 ||
    size > maximum ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{0,8}[1-9])?Z$/.test(modifiedAt) ||
    !Number.isFinite(Date.parse(modifiedAt)) ||
    new Date(modifiedAt).toISOString().slice(0, 19) !== modifiedAt.slice(0, 19)
  )
    return null
  const query = new URLSearchParams({
    path,
    size: String(size),
    modifiedAt,
    hidden: hidden ? '1' : '0',
  })
  return query.toString().length <= 3 * 4096 + 128 ? query : null
}

export function decodeDigest(value: unknown) {
  if (
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === 1 &&
    Object.hasOwn(value, 'sha256') &&
    'sha256' in value &&
    typeof value.sha256 === 'string' &&
    /^[a-f0-9]{64}$/.test(value.sha256)
  )
    return { digest: value.sha256 }
  return 'unavailable' as const
}

export function checkBytes(query: URLSearchParams, signal: AbortSignal) {
  return readEntryReport<{ digest: string } | 'unavailable' | 'changed' | 'large'>(
    'integrity',
    query,
    signal,
    decodeDigest,
    (status) => (status === 409 ? 'changed' : status === 413 ? 'large' : 'unavailable'),
  )
}

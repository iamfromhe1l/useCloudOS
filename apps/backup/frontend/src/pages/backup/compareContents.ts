import { validCopyPath } from '@/features/restore-copy'

import { parseBackupTime } from './backupTime'
import {
  type ComparedPage,
  ComparisonError,
  type CurrentFile,
  type PageIdentity,
  readComparison,
} from './comparePage'
import type { SnapshotEntry } from './SnapshotEntries'

export function canCheck(
  { source, folder }: PageIdentity,
  entry: SnapshotEntry,
  row: CurrentFile | undefined,
) {
  return (
    entry.directory === false &&
    row?.status === 'same_size' &&
    Number.isSafeInteger(entry.size) &&
    entry.size >= 0 &&
    entry.size <= 8 * 1024 * 1024 &&
    entry.size === row.currentSize &&
    validCopyPath([source, folder, entry.name].filter(Boolean).join('/'))
  )
}
export function decodeObservation(value: unknown, identity: PageIdentity, name: string) {
  const expected = { ...identity, name }
  const invalid = new ComparisonError('Content check unavailable. Compare sizes again.')
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid
  const record = value as Record<string, unknown>
  if (
    Object.keys(record).length !== 9 ||
    Object.entries(expected).some(([key, v]) => record[key] !== v)
  )
    throw invalid
  const { status, observedAt } = record
  if (
    (status !== 'match' && status !== 'different' && status !== 'unknown') ||
    typeof observedAt !== 'string' ||
    observedAt.startsWith('0000-') ||
    observedAt.startsWith('0001-01-01T00:00:00') ||
    !parseBackupTime(observedAt)
  )
    throw invalid
  return { status, observedAt } as const
}
export async function compareContents(
  page: ComparedPage,
  name: string,
  row: CurrentFile | undefined,
  signal: AbortSignal,
) {
  const entry = page.entries.find((e) => e.name === name)
  if (!entry || !canCheck(page.identity, entry, row))
    throw new ComparisonError('File unavailable for comparison.')
  const response = await readComparison(page, signal, name)
  if (
    response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
  )
    throw new ComparisonError('Content check unavailable.')
  return decodeObservation(await response.json(), page.identity, name)
}

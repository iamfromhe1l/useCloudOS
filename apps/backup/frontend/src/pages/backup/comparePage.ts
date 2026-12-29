import { validCopyPath } from '@/features/restore-copy'
import { planRoute } from '@/shared/api'

import type { SnapshotEntry } from './SnapshotEntries'

export type PageIdentity = {
  plan: string
  snapshot: string
  source: string
  revision: string
  folder: string
  after: string
}
export type CurrentFile =
  | { status: 'same_size' | 'size_changed'; currentSize: number }
  | { status: 'missing' | 'type_changed' | 'unknown' }
export type ComparedPage = { identity: PageIdentity; entries: SnapshotEntry[]; next?: string }

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
function size(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}
export function eligiblePage(page: ComparedPage) {
  return validSnapshotPage(page) && page.entries.some((e) => !e.directory)
}
export function validSnapshotPage({ identity, entries, next }: ComparedPage) {
  return (
    typeof identity.source === 'string' &&
    typeof identity.folder === 'string' &&
    typeof identity.plan === 'string' &&
    typeof identity.snapshot === 'string' &&
    !!identity.plan &&
    !!identity.snapshot &&
    /^[0-9a-f]{64}$/.test(identity.revision) &&
    validCopyPath(identity.source) &&
    (!identity.folder || validCopyPath(identity.folder)) &&
    typeof identity.after === 'string' &&
    (next === undefined || typeof next === 'string') &&
    entries.length <= 100 &&
    new Set(entries.map((e) => e.name)).size === entries.length &&
    entries.every(
      (e) =>
        typeof e.name === 'string' &&
        validCopyPath(e.name) &&
        !e.name.includes('/') &&
        typeof e.directory === 'boolean' &&
        size(e.size),
    )
  )
}
export class ComparisonError extends Error {}
function invalid(): never {
  throw new ComparisonError('Page could not be verified. Reopen this snapshot.')
}
export function decodeComparison(value: unknown, page: ComparedPage) {
  if (
    !eligiblePage(page) ||
    !record(value) ||
    !Array.isArray(value.entries) ||
    value.entries.length !== page.entries.length ||
    value.next !== page.next
  )
    invalid()
  for (const [i, e] of page.entries.entries()) {
    const row: unknown = value.entries[i]
    if (
      !record(row) ||
      Object.keys(row).length !== 3 ||
      row.name !== e.name ||
      row.directory !== e.directory ||
      row.size !== e.size
    )
      invalid()
  }
  if (!('comparison' in value))
    throw new ComparisonError('This Backup version does not support comparison.')
  const c = value.comparison
  if (
    !record(c) ||
    !Array.isArray(c.files) ||
    Object.keys(c).length !== 7 ||
    Object.entries(page.identity).some(([key, v]) => c[key] !== v)
  )
    invalid()
  const files = page.entries.filter((e) => !e.directory)
  if (c.files.length !== files.length) invalid()
  const result = new Map<string, CurrentFile>()
  for (const row of c.files as unknown[]) {
    if (!record(row) || typeof row.name !== 'string' || result.has(row.name)) invalid()
    const entry = files.find((e) => e.name === row.name)
    if (!entry) invalid()
    const { status, currentSize } = row
    if (status === 'same_size' || status === 'size_changed') {
      if (
        Object.keys(row).length !== 3 ||
        !size(currentSize) ||
        (status === 'same_size') !== (currentSize === entry.size)
      )
        invalid()
      result.set(row.name, { status, currentSize })
    } else {
      if (
        (status !== 'missing' && status !== 'type_changed' && status !== 'unknown') ||
        Object.keys(row).length !== 2 ||
        'currentSize' in row
      )
        invalid()
      result.set(row.name, { status })
    }
  }
  return result
}
const errors: Record<number, string> = {
  400: 'This page cannot be compared.',
  401: 'Session expired.',
  403: 'Access to compare files was denied.',
  409: 'Snapshot changed or busy. Reopen it before comparing.',
  422: 'Snapshot could not be verified.',
  408: 'Comparison interrupted.',
  504: 'Comparison timed out.',
}
export async function readComparison(page: ComparedPage, signal: AbortSignal, verify?: string) {
  const { plan, ...rest } = page.identity
  if (!eligiblePage(page)) invalid()
  const route = planRoute('restore', plan, {
    ...rest,
    browse: '1',
    compare: '1',
    ...(verify === undefined ? {} : { verify }),
  })
  const response = await fetch('/api/apps/backup/' + route, {
    cache: 'no-store',
    redirect: 'error',
    credentials: 'same-origin',
    signal,
  })
  if (response.status !== 200)
    throw new ComparisonError(errors[response.status] ?? 'Comparison unavailable.')
  return response
}
export async function comparePage(page: ComparedPage, signal: AbortSignal) {
  const response = await readComparison(page, signal)
  return decodeComparison(await response.json(), page)
}

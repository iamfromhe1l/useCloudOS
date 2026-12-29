import { validCopyPath } from '@/features/restore-copy'
import { planRoute } from '@/shared/api'

export type Pair = {
  plan: string
  source: string
  from: string
  fromRevision: string
  to: string
  toRevision: string
}
type Kind = 'file' | 'directory'
type Row = {
  path: string
  status: 'added' | 'removed' | 'changed' | 'typeChanged'
  fromKind?: Kind
  fromSize?: number
  toKind?: Kind
  toSize?: number
}
type Totals = Record<Row['status'] | 'unchanged', number>
export type Report = { summary: Totals; changes: Row[] }
class Invalid extends Error {}
function requireValid(ok: unknown): asserts ok {
  if (!ok) throw new Invalid('Comparison could not be verified.')
}
function exact(value: unknown, keys: string[]): asserts value is Record<string, unknown> {
  requireValid(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).length === keys.length &&
      keys.every((k) => Object.hasOwn(value, k)),
  )
}
const count = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
function side(kind: unknown, size: unknown) {
  return (kind === 'file' && count(size)) || (kind === 'directory' && size === 0)
}
function precedes(left: Uint8Array, right: Uint8Array) {
  const i = left.findIndex((v, i) => v !== right[i])
  return i < 0 ? left.length < right.length : i < right.length && left[i]! < right[i]!
}
export function decodeDiff(value: unknown, pair: Pair): Report {
  exact(value, [...Object.keys(pair), 'complete', 'summary', 'changes'])
  requireValid(value.complete === true && Object.entries(pair).every(([k, v]) => value[k] === v))
  const { summary, changes } = value
  const seen = { added: 0, removed: 0, changed: 0, typeChanged: 0 }
  exact(summary, [...Object.keys(seen), 'unchanged'])
  requireValid(count(summary.unchanged) && Array.isArray(changes) && changes.length <= 256)
  let previous: Uint8Array = new Uint8Array()
  let budget = 65536
  let remainingBytes = 2 ** 30
  const encoder = new TextEncoder()
  for (const row of changes as unknown[]) {
    requireValid(row && typeof row === 'object' && 'status' in row)
    const status = row.status
    requireValid(
      status === 'added' ||
        status === 'removed' ||
        status === 'changed' ||
        status === 'typeChanged',
    )
    if (status === 'changed') exact(row, ['path', 'status', 'fromSize', 'toSize'])
    else
      exact(row, [
        'path',
        'status',
        ...(status === 'added' ? [] : ['fromKind', 'fromSize']),
        ...(status === 'removed' ? [] : ['toKind', 'toSize']),
      ])
    const { path, fromKind, fromSize, toKind, toSize } = row as Record<string, unknown>
    requireValid(
      typeof path === 'string' &&
        validCopyPath(path) &&
        !path.includes(':') &&
        !/[\uD800-\uDFFF]/u.test(path),
    )
    const bytes = encoder.encode(path)
    budget -= bytes.length
    requireValid(budget >= 0 && precedes(previous, bytes))
    previous = bytes
    if (status === 'changed') {
      requireValid(count(fromSize) && count(toSize) && (fromSize !== 0 || toSize !== 0))
    } else {
      if (status !== 'added') requireValid(side(fromKind, fromSize))
      if (status !== 'removed') requireValid(side(toKind, toSize))
      if (status === 'typeChanged') requireValid(fromKind !== toKind)
    }
    if (typeof fromSize === 'number') remainingBytes -= fromSize
    if (typeof toSize === 'number') remainingBytes -= toSize
    requireValid(remainingBytes >= 0)
    seen[status]++
  }
  requireValid(Object.entries(seen).every(([k, v]) => summary[k] === v))
  const counts = summary as Totals
  // Each side is limited to the archive's 10,000 entries.
  requireValid(counts.unchanged + changes.length - Math.min(seen.added, seen.removed) <= 10_000)
  return { summary: counts, changes: changes as Row[] }
}
const errors: Record<number, string> = {
  401: 'Session expired.',
  403: 'Access denied.',
  409: 'Snapshots changed or busy. Check the dates again.',
  422: 'Snapshots could not be verified.',
  413: 'Too many changes to compare.',
  408: 'Comparison interrupted.',
  504: 'Comparison timed out.',
}
export async function compareSnapshots(pair: Pair, signal: AbortSignal) {
  const { plan, ...rest } = pair
  const route = planRoute('restore', plan, { diff: '1', ...rest, file: '.', pick: '.' })
  const response = await fetch('/api/apps/backup/' + route, {
    signal,
    redirect: 'error',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  })
  if (response.status !== 200)
    throw new Invalid(errors[response.status] ?? 'Comparison unavailable.')
  requireValid(
    response.headers.get('content-type')?.split(';')[0]?.trim() === 'application/json' &&
      response.body,
  )
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let left = 512 * 1024
  let text = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      left -= value.byteLength
      requireValid(left >= 0)
      text += decoder.decode(value, { stream: true })
    }
    return decodeDiff(JSON.parse(text + decoder.decode()), pair)
  } finally {
    void reader.cancel().catch(() => undefined)
  }
}
export function diffError(error: unknown) {
  return error instanceof Invalid ? error.message : 'Comparison unavailable.'
}

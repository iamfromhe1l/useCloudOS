import { readFolderReport } from './folder-report'
import { safeFolder } from './folder-usage'

export type Scope = { left: string; right: string; hidden: boolean; mode: 'metadata' | 'content' }
export const labels = {
  onlyLeft: 'Left only',
  onlyRight: 'Right only',
  sizeChanged: 'Size differs',
  contentChanged: 'Content differs',
  typeChanged: 'Type differs',
}
type Status = keyof typeof labels
type Kind = 'file' | 'directory'
export type Difference = {
  path: string
  status: Status
  leftKind?: Kind
  rightKind?: Kind
  leftSize?: number
  rightSize?: number
}
export type Report = {
  summary: Record<Status | 'sameSize' | 'sameContent' | 'sameDirectory', number>
  differences: Difference[]
}
const reasons = ['limit', 'changed', 'unsupported', 'unavailable'] as const
export type Outcome =
  Report | (typeof reasons)[number] | 'timeout' | 'denied' | 'cancelled' | 'busy'
const encoder = new TextEncoder()
const statuses = Object.keys(labels) as Status[]
const counts = [...statuses, 'sameSize', 'sameContent', 'sameDirectory'] as const

export function separate({ left, right, hidden, mode }: Scope) {
  return (
    (mode === 'metadata' || mode === 'content') &&
    typeof hidden === 'boolean' &&
    safeFolder(left, hidden) &&
    safeFolder(right, hidden) &&
    left !== right &&
    !left.startsWith(right + '/') &&
    !right.startsWith(left + '/')
  )
}
function record(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === 'object' && !Array.isArray(x)
}
function exact(x: Record<string, unknown>, keys: readonly string[]) {
  return Object.keys(x).length === keys.length && keys.every((k) => Object.hasOwn(x, k))
}
function size(x: unknown): x is number {
  return typeof x === 'number' && Number.isSafeInteger(x) && x >= 0
}
function entry(kind: unknown, n: unknown) {
  return kind === 'file' ? size(n) : kind === 'directory' && n === 0
}
function validRow(x: unknown): x is Difference {
  if (!record(x) || typeof x.path !== 'string') return false
  const { status, leftKind: l, rightKind: r, leftSize: a, rightSize: b } = x
  const base = ['path', 'status']
  switch (status) {
    case 'onlyLeft':
      return exact(x, [...base, 'leftKind', 'leftSize']) && entry(l, a)
    case 'onlyRight':
      return exact(x, [...base, 'rightKind', 'rightSize']) && entry(r, b)
    case 'typeChanged':
      return (
        exact(x, [...base, 'leftKind', 'leftSize', 'rightKind', 'rightSize']) &&
        l !== r &&
        entry(l, a) &&
        entry(r, b)
      )
    case 'sizeChanged':
    case 'contentChanged':
      return (
        exact(x, [...base, 'leftSize', 'rightSize']) &&
        size(a) &&
        size(b) &&
        (status === 'sizeChanged' ? a !== b : a === b && a > 0)
      )
    default:
      return false
  }
}
// Go sorts UTF-8 byte strings, including names outside the BMP.
function follows(prev: Uint8Array, next: Uint8Array) {
  for (let i = 0; i < Math.min(prev.length, next.length); i++)
    if (prev[i] !== next[i]) return prev[i]! < next[i]!
  return prev.length < next.length
}
function validSummary(value: unknown): value is Report['summary'] {
  return (
    record(value) &&
    exact(value, counts) &&
    counts.every((k) => size(value[k]) && value[k] <= 10000)
  )
}
export function decodeComparison(data: unknown, scope: Scope): Outcome {
  const bad = 'unavailable'
  const keys = ['left', 'right', 'hidden', 'mode', 'complete']
  if (
    !separate(scope) ||
    !record(data) ||
    data.left !== scope.left ||
    data.right !== scope.right ||
    data.mode !== scope.mode ||
    data.hidden !== scope.hidden
  )
    return bad
  if (data.complete === false && exact(data, [...keys, 'reason']))
    return reasons.find((r) => r === data.reason) ?? bad
  const { summary: s, differences: rows } = data
  if (
    data.complete !== true ||
    !exact(data, [...keys, 'summary', 'differences']) ||
    !validSummary(s) ||
    !Array.isArray(rows) ||
    rows.length > 256
  )
    return bad
  if (scope.mode === 'metadata' ? s.sameContent || s.contentChanged : s.sameSize) return bad
  let budget = Number.MAX_SAFE_INTEGER
  let files = 2 * (s.sameSize + s.sameContent)
  let entries = files + 2 * s.sameDirectory
  let read = 0,
    paths = 0
  let prev = new Uint8Array()
  const remaining = { ...s }
  const seen = new Map<string, Difference>()
  const parents = new Set<string>()
  for (const row of rows) {
    if (!validRow(row) || --remaining[row.status] < 0) return bad
    const { path, leftKind, rightKind, leftSize, rightSize } = row
    const bytes = encoder.encode(path)
    paths += bytes.length
    if (!follows(prev, bytes) || paths > 65536 || !safeFolder(path, scope.hidden)) return bad
    prev = bytes
    const parts = path.split('/')
    if (
      parts.length > 33 ||
      (parts.length > 32 && (leftKind === 'directory' || rightKind === 'directory'))
    )
      return bad
    if (row.status === 'contentChanged') read += 2 * leftSize!
    for (const [root, kind, n] of [
      [scope.left, leftKind, leftSize],
      [scope.right, rightKind, rightSize],
    ] as const) {
      if (n === undefined) continue
      if (n > budget) return bad
      budget -= n
      if (!safeFolder(root + '/' + path, scope.hidden)) return bad
      entries++
      if (kind !== 'directory') files++
    }
    // The nearest explicit parent already passed these checks. An omitted
    // directory must exist on both sides, even for a one-sided child.
    let left = leftSize !== undefined
    let right = rightSize !== undefined
    for (let i = path.lastIndexOf('/'); i > 0; i = path.lastIndexOf('/', i - 1)) {
      const parent = path.slice(0, i)
      const ancestor = seen.get(parent)
      if (ancestor) {
        if (
          (left && ancestor.leftKind !== 'directory') ||
          (right && ancestor.rightKind !== 'directory')
        )
          return bad
        break
      }
      parents.add(parent)
      left = true
      right = true
    }
    seen.set(path, row)
  }
  if (
    entries > 10000 ||
    files > 1000 ||
    read > 128 * 1024 * 1024 ||
    parents.size > s.sameDirectory ||
    statuses.some((k) => remaining[k] !== 0)
  )
    return bad
  return { summary: s, differences: [...seen.values()] }
}
export async function compareFolders(scope: Scope, signal: AbortSignal): Promise<Outcome> {
  if (!separate(scope)) return 'unavailable'
  const { left, right, hidden, mode } = scope
  const query = new URLSearchParams({ left, right, hidden: hidden ? '1' : '0', mode })
  return readFolderReport('folder-compare', query, signal, (data) => decodeComparison(data, scope))
}

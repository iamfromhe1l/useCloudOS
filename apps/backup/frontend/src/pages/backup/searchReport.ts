import { validCopyPath } from '@/features/restore-copy'
import { planRoute } from '@/shared/api'

import { precedes, snapshotJson } from './snapshotJson'

export type SearchScope = { plan: string; source: string; snapshot: string; revision: string }
export type Match = { path: string; kind: 'file' | 'directory'; size: number }
const encoder = new TextEncoder()
export function searchRoute({ plan, source, snapshot, revision }: SearchScope, q: string) {
  if (
    !validCopyPath(source) ||
    !plan ||
    !snapshot ||
    !/^[a-f0-9]{64}$/.test(revision) ||
    !q.trim() ||
    /[\p{Cc}\uD800-\uDFFF]/u.test(q) ||
    encoder.encode(q).length > 256
  )
    return
  const route = planRoute('restore', plan, {
    source,
    snapshot,
    revision,
    search: '1',
    q,
    file: '.',
    pick: '.',
  })
  if (route.slice(route.indexOf('?') + 1).length <= 8192) return route
}
function exact(value: unknown, keys: string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((k) => Object.hasOwn(value, k))
  )
}
export function matches(value: unknown, scope: SearchScope, query: string): Match[] {
  const invalid = new Error('Unverified search response')
  if (
    !exact(value, ['plan', 'source', 'snapshot', 'revision', 'query', 'complete', 'matches']) ||
    !Object.entries(scope).every(([k, v]) => value[k] === v) ||
    value.query !== query ||
    value.complete !== true ||
    !Array.isArray(value.matches) ||
    value.matches.length > 100
  )
    throw invalid
  // Literal substring with Unicode simple folding, without locale or normalization.
  const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const literal = new RegExp(escape(query), 'iu')
  // Lower bound only: one header per distinct entry, plus two end blocks.
  let archive = 2 ** 30 - 1024
  let index = 4 * 1024 * 1024
  const seen = new Map<string, string>()
  const siblings = new Map<string, string[]>()
  let previous: Uint8Array = new Uint8Array()
  let remaining = 65536
  for (const row of value.matches as unknown[]) {
    if (!exact(row, ['path', 'kind', 'size'])) throw invalid
    const { path, kind, size } = row
    if (
      typeof path !== 'string' ||
      /[\\%\p{Cc}]/u.test(path) ||
      path
        .split('/')
        .some(
          (part) =>
            !part ||
            part.startsWith('.upload-') ||
            /[. ]$/.test(part) ||
            encoder.encode(part).length > 255,
        ) ||
      path.split('/').length > (kind === 'directory' ? 63 : 64) ||
      !literal.test(path) ||
      /[:\uD800-\uDFFF]/u.test(path) ||
      typeof size !== 'number' ||
      !Number.isSafeInteger(size) ||
      size < 0 ||
      size > archive ||
      (kind !== 'file' && (kind !== 'directory' || size !== 0))
    )
      throw invalid
    const bytes = encoder.encode(path)
    remaining -= bytes.length
    if (bytes.length > 4096 || remaining < 0 || !precedes(previous, bytes)) throw invalid
    previous = bytes
    archive -= Math.ceil(size / 512) * 512
    // Sorted paths place every reported parent before its children. An
    // unreported parent can only be a nonmatching directory.
    let parent = ''
    for (const part of path.split('/')) {
      const name = parent ? parent + '/' + part : part
      const entryKind = name === path ? kind : 'directory'
      const prior = seen.get(name)
      if (prior) {
        if (prior !== entryKind) throw invalid
      } else {
        if (name !== path && literal.test(name)) throw invalid
        const names = siblings.get(parent) ?? []
        if (names.length) {
          const equivalent = new RegExp('^' + escape(part) + '$', 'iu')
          if (names.some((other) => equivalent.test(other))) throw invalid
        }
        names.push(part)
        siblings.set(parent, names)
        seen.set(name, entryKind)
        archive -= 512
        index -= encoder.encode(name).length
        if (archive < 0 || index < 0 || seen.size > 10000) throw invalid
      }
      parent = name
    }
  }
  return value.matches as Match[]
}
const errors: Record<number, string> = {
  401: 'Session expired.',
  403: 'Access denied.',
  409: 'Snapshot changed or busy. Check the date again.',
  413: 'Search limit reached. Try a more specific path.',
  422: 'Snapshot could not be verified.',
  408: 'Search interrupted.',
  504: 'Search timed out.',
}
class SearchError extends Error {}
export async function searchSnapshot(scope: SearchScope, query: string, signal: AbortSignal) {
  const route = searchRoute(scope, query)
  if (!route) throw new Error()
  return matches(
    await snapshotJson(
      route,
      signal,
      256 * 1024,
      (status) => new SearchError(errors[status] ?? 'Search unavailable.'),
    ),
    scope,
    query,
  )
}
export function searchError(error: unknown) {
  return error instanceof SearchError ? error.message : 'Search could not be verified.'
}

import { ApiError } from '@usecloud/app-sdk'

import { entriesRoute, type FileEntry, parent } from '@/entities/file-entry'
import { api } from '@/shared/api'

import { safeFolder } from './folder-usage'

export type Target = { path: string; size: number; kind: 'file' | 'directory' }
export type Listing =
  | { selected: FileEntry; others: FileEntry[] }
  | 'missing'
  | 'changed'
  | 'large'
  | 'unavailable'
  | 'denied'

// A page is not proof of absence. Don't join pages across changing folders.
export function locate(data: unknown, target: Target, hidden: boolean): Listing {
  if (
    !data ||
    typeof data !== 'object' ||
    !('offset' in data) ||
    data.offset !== 0 ||
    !('limit' in data) ||
    data.limit !== 100 ||
    !('total' in data) ||
    typeof data.total !== 'number' ||
    !Number.isSafeInteger(data.total) ||
    !('entries' in data) ||
    !Array.isArray(data.entries)
  )
    return 'unavailable'
  if (data.total > 100) return 'large'
  if (data.total !== data.entries.length) return 'unavailable'
  const folder = parent(target.path)
  const seen = new Set<string>()
  const others: FileEntry[] = []
  let selected: FileEntry | undefined
  for (const e of data.entries) {
    if (
      !e ||
      typeof e.name !== 'string' ||
      !e.name ||
      e.name.includes('/') ||
      e.path !== folder + '/' + e.name ||
      !safeFolder(e.path, hidden) ||
      seen.has(e.path) ||
      !['file', 'directory', 'symlink'].includes(e.kind) ||
      !Number.isSafeInteger(e.size) ||
      e.size < 0
    )
      return 'unavailable'
    seen.add(e.path)
    if (e.path === target.path) selected = e
    else others.push(e)
  }
  if (!selected) return 'missing'
  if (selected.kind !== target.kind || (target.kind === 'file' && selected.size !== target.size))
    return 'changed'
  return { selected, others }
}

export async function readFolder(
  target: Target,
  hidden: boolean,
  filtered: boolean,
  signal: AbortSignal,
): Promise<Listing> {
  const folder = parent(target.path)
  if (!folder || !safeFolder(target.path, hidden)) return 'unavailable'
  const name = target.path.slice(folder.length + 1)
  try {
    const data = await api.request<unknown>(
      entriesRoute(folder, 'name', hidden, 0, filtered ? name : ''),
      {
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
      },
    )
    return locate(data, target, hidden)
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 401 || error.status === 403) return 'denied'
      if (error.status === 404) return 'missing'
    }
    return 'unavailable'
  }
}

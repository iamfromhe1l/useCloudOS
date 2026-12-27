import { ApiError } from '@usecloud/app-sdk'

import type { FileEntry, StorageRoot } from '@/entities/file-entry'
import { api } from '@/shared/api'

export function parent(path: string) {
  return path.slice(0, Math.max(0, path.lastIndexOf('/')))
}

export function eligible(items: readonly FileEntry[]) {
  return (
    items.length > 0 &&
    items.every(
      (item) =>
        (item.kind === 'file' || item.kind === 'directory') &&
        parent(item.path) === parent(items[0]?.path ?? ''),
    )
  )
}

export function allowed(items: readonly FileEntry[], folder: string) {
  return (
    eligible(items) &&
    folder !== parent(items[0]?.path ?? '') &&
    !items.some((item) => folder === item.path || folder.startsWith(item.path + '/'))
  )
}

export const outcomes = {
  pending: 'Not attempted',
  moved: 'Moved',
  conflict: 'Skipped — name already exists',
  blocked: 'Not moved — check access and refresh both folders',
  unknown: 'Outcome unknown — check both folders before trying again',
}
export type Outcome = keyof typeof outcomes

export async function moveBatch(
  items: readonly FileEntry[],
  folder: string,
  signal: AbortSignal,
  report: (index: number, result: Outcome) => void,
  shouldStop: () => boolean = () => false,
  connection?: AbortSignal,
) {
  if (!allowed(items, folder)) return
  const lifetime = connection ? AbortSignal.any([signal, connection]) : signal
  for (const [index, item] of items.entries()) {
    if (lifetime.aborted || shouldStop()) return
    let submitted = false
    try {
      const requestSignal = AbortSignal.any([lifetime, AbortSignal.timeout(30000)])
      const root = await api.request<StorageRoot>('/root', { signal: requestSignal })
      if (lifetime.aborted || shouldStop()) return
      if (root.writable !== true) {
        report(index, 'blocked')
        return
      }
      submitted = true
      const result = await api.request<void>('/move', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: requestSignal,
        body: JSON.stringify({
          source: item.path,
          target: folder ? folder + '/' + item.name : item.name,
        }),
      })
      if (signal.aborted) return
      if (connection?.aborted || result !== undefined) {
        report(index, 'unknown')
        return
      }
      report(index, 'moved')
    } catch (error) {
      if (signal.aborted) return
      if (connection?.aborted) {
        if (submitted) report(index, 'unknown')
        return
      }
      if (
        submitted &&
        error instanceof ApiError &&
        error.status === 409 &&
        error.code === 'ALREADY_EXISTS'
      ) {
        report(index, 'conflict')
        continue
      }
      const refused = error instanceof ApiError && [400, 401, 403, 404, 429].includes(error.status)
      report(index, !submitted || refused ? 'blocked' : 'unknown')
      return
    }
  }
}

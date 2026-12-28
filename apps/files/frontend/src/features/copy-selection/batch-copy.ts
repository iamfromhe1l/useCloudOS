import { ApiError } from '@usecloud/app-sdk'

import type { FileEntry, StorageRoot } from '@/entities/file-entry'
import { api } from '@/shared/api'

import { allocateCopyNames } from './copy-names'

export interface CopyTarget {
  source: string
  folder?: string
  label: string
  name: string
}
export type CopyResult =
  'copied' | 'conflict' | 'unavailable' | 'rejected' | 'unconfirmed' | 'unchecked' | 'pending'
const MAX_BYTES = 100 * 1024 * 1024

export function planCopy(
  selected: readonly FileEntry[],
  visible: readonly FileEntry[],
  maxFileBytes: number,
): { targets: CopyTarget[]; reason: string } {
  const fail = (reason: string) => ({ targets: [], reason })
  if (!selected.length) return fail('')
  if (selected.length > 10 || selected.some(({ kind }) => kind !== 'file')) {
    return fail('Select up to 10 regular files, without folders or links.')
  }
  if (
    !maxFileBytes ||
    selected.some(({ size }) => !Number.isSafeInteger(size) || size < 0 || size > maxFileBytes) ||
    selected.reduce((sum, { size }) => sum + size, 0) > MAX_BYTES
  ) {
    return fail('Use files within the storage limit and at most 100 MiB total selection size.')
  }
  const encoder = new TextEncoder()
  const names = allocateCopyNames(
    selected.map(({ name }) => name),
    visible.map(({ name }) => name),
  )
  const targets: CopyTarget[] = []
  for (const [index, entry] of selected.entries()) {
    const name = names[index]
    const path = entry.path.slice(0, entry.path.lastIndexOf('/') + 1) + name
    if (!name || encoder.encode(path).length > 4096) {
      return fail('The destination path is too long to copy this selection.')
    }
    targets.push({ source: entry.path, label: entry.name, name })
  }
  return { targets, reason: '' }
}

export function copyTarget(target: CopyTarget, signal: AbortSignal) {
  return api.request('/copy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(
      target.folder === undefined
        ? { source: target.source, name: target.name }
        : { source: target.source, folder: target.folder },
    ),
    signal,
  })
}

export async function runCopyBatch(
  targets: readonly CopyTarget[],
  signal: AbortSignal,
  shouldStop: () => boolean,
  report: (index: number, result: CopyResult) => void,
  request: typeof copyTarget = copyTarget,
  connection?: AbortSignal,
) {
  for (const [index, target] of targets.entries()) {
    if (signal.aborted || connection?.aborted || shouldStop()) return
    const lifetime = AbortSignal.any([
      signal,
      ...(connection ? [connection] : []),
      AbortSignal.timeout(35000),
    ])
    if (target.folder !== undefined) {
      try {
        const root = await api.request<StorageRoot>('/root', {
          signal: lifetime,
          cache: 'no-store',
        })
        if (signal.aborted || shouldStop() || lifetime.aborted) return
        if (root.writable !== true) {
          report(index, 'rejected')
          return
        }
      } catch {
        if (!signal.aborted) report(index, 'unchecked')
        return
      }
    }
    try {
      const response = await request(target, lifetime)
      if (lifetime.aborted || response !== undefined) {
        if (!signal.aborted) report(index, 'unconfirmed')
        return
      }
      if (!signal.aborted) report(index, 'copied')
    } catch (reason) {
      if (signal.aborted) return
      if (!lifetime.aborted && reason instanceof ApiError) {
        if (reason.status === 409) {
          report(index, 'conflict')
          continue
        }
        if (reason.status === 404) {
          report(index, 'unavailable')
          continue
        }
        if (reason.status === 413) {
          report(index, 'rejected')
          continue
        }
        if ([400, 401, 403, 429, 507].includes(reason.status)) {
          report(index, 'rejected')
          return
        }
      }
      // A disconnected or timed-out client cannot know whether the copy committed.
      report(index, 'unconfirmed')
      return
    }
  }
}

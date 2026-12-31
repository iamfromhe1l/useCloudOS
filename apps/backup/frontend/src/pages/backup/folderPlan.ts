import { validCopyPath } from '@/features/restore-copy'
import { planRoute } from '@/shared/api'

import type { PageIdentity } from './comparePage'
import { snapshotJson } from './snapshotJson'

export type Totals = { files: number; directories: number; bytes: number }
function path(value: string, depth: number) {
  return (
    validCopyPath(value) &&
    value.normalize() === value &&
    !/[:\p{Cs}]/u.test(value) &&
    value.split('/').length <= depth &&
    !value.split('/').some((part) => part.endsWith('.'))
  )
}
export function canPlan({ plan, snapshot, revision, folder, source }: PageIdentity) {
  return (
    /^(default|[A-Z2-7]{26})$/.test(plan) &&
    /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(snapshot) &&
    /^[a-f0-9]{64}$/.test(revision) &&
    path(folder, 63) &&
    path(source, 64)
  )
}
export function previewRoute(identity: PageIdentity, target: string) {
  if (
    !canPlan(identity) ||
    !path(target, 63) ||
    target.split('/').some((part) => part.startsWith('.'))
  )
    return
  const { plan, snapshot, source, revision, folder } = identity
  // Both sentinels must reach older services, which reject this selection.
  const route = planRoute('restore', plan, {
    source,
    snapshot,
    revision,
    folderPlan: '1',
    folder,
    target,
    file: '.',
    pick: '.',
  })
  if (route.slice(route.indexOf('?') + 1).length <= 8192) return route
}

export class PlanError extends Error {
  constructor(readonly status: number) {
    super('Folder check unavailable')
  }
}
export async function checkFolder(
  identity: PageIdentity,
  target: string,
  signal: AbortSignal,
): Promise<Totals> {
  const route = previewRoute(identity, target)
  if (!route) throw new PlanError(400)
  const result = await snapshotJson(
    route,
    signal,
    64 * 1024,
    (status) => new PlanError(status),
    (headers) =>
      headers.get('Cache-Control') === 'no-store' &&
      !headers.has('Content-Disposition') &&
      !headers.has('Content-Range'),
  )
  signal.throwIfAborted()
  const { plan, source, snapshot, revision, folder } = identity
  const echo = { plan, source, snapshot, revision, folder, target, complete: true }
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw new PlanError(0)
  const data = result as Record<string, unknown>
  const { files, directories, bytes } = data
  if (
    Object.keys(data).length !== 10 ||
    Object.entries(echo).some(([k, v]) => data[k] !== v) ||
    typeof files !== 'number' ||
    typeof directories !== 'number' ||
    typeof bytes !== 'number' ||
    ![files, directories, bytes].every(Number.isSafeInteger) ||
    files < 0 ||
    directories < 1 ||
    files + directories > 256 ||
    bytes < 0 ||
    bytes > 8 * 1024 * 1024 ||
    (!files && bytes !== 0)
  )
    throw new PlanError(0)
  return { files, directories, bytes }
}

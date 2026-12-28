import type { InstalledApplication } from '@/entities/application'
import { request } from '@/shared/api'

type InstalledState = Pick<InstalledApplication, 'digest' | 'updateSnapshot' | 'status'> & {
  manifest: Pick<InstalledApplication['manifest'], 'backend' | 'runtime'>
}

interface PendingUpdate {
  attempt: string
  targetDigest: string
  previousSnapshot: string
}

function key(id: string) {
  return 'usecloud:unconfirmed-update:' + id
}

export function hasPendingUpdate(id: string) {
  try {
    return sessionStorage.getItem(key(id)) !== null
  } catch {
    // A blocked storage read cannot establish absence of an earlier submission.
    return true
  }
}

export function startUpdate(id: string, targetDigest: string, previousSnapshot: string) {
  const attempt = crypto.randomUUID()
  sessionStorage.setItem(key(id), JSON.stringify({ attempt, targetDigest, previousSnapshot }))
  return attempt
}

export function clearUpdate(id: string) {
  sessionStorage.removeItem(key(id))
}

export async function checkAttempt(id: string, installed?: InstalledState) {
  const raw = sessionStorage.getItem(key(id))
  const pending = raw ? (JSON.parse(raw) as Partial<PendingUpdate>) : null
  if (!pending?.attempt || !installed) return 'unknown'
  const { result } = await request<{ result: string }>(
    '/api/v1/apps/' +
      encodeURIComponent(id) +
      '/update-attempt/' +
      encodeURIComponent(pending.attempt),
  )
  if (result === 'success' && installed.digest === pending.targetDigest) return result
  if (result === 'recovery_required' || result === 'rejected') return result
  if (
    result === 'rolled_back' &&
    installed.updateSnapshot === pending.previousSnapshot &&
    (installed.status === 'running' ||
      (installed.status === 'ready' &&
        !installed.manifest.backend &&
        installed.manifest.runtime.type !== 'container'))
  ) {
    return result
  }
  return 'unknown'
}

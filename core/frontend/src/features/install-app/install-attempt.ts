import type { InstalledApplication } from '@/entities/application'
import { request } from '@/shared/api'

type Reference = { attempt: string; digest: string; version: string }

// The key is local to this admin's tab. Only Core can establish ownership.
export function installKey(session: { id: string; role: string } | undefined, id: string) {
  return session?.role === 'admin' && session.id
    ? 'usecloud:install:' + JSON.stringify([session.id, id])
    : null
}

export function pendingInstall(key: string | null) {
  if (!key) return false
  try {
    return sessionStorage.getItem(key) !== null
  } catch {
    return true
  }
}

export function reserveReference(key: string | null, digest: string, version: string) {
  if (!key || pendingInstall(key)) return
  const reference = { attempt: crypto.randomUUID(), digest, version }
  sessionStorage.setItem(key, JSON.stringify(reference))
  return reference
}

export function readReference(key: string) {
  try {
    const raw = sessionStorage.getItem(key)
    if (!raw) return
    const item = JSON.parse(raw) as Reference
    if (
      /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(item.attempt) &&
      /^[a-f0-9]{64}$/.test(item.digest) &&
      typeof item.version === 'string'
    )
      return item
  } catch {
    return
  }
}

export function clearReference(key: string, ref: Reference) {
  if (sessionStorage.getItem(key) === JSON.stringify(ref)) sessionStorage.removeItem(key)
}

export async function checkInstall(
  id: string,
  ref: Reference,
  signal: AbortSignal,
  readRegistry: () => Promise<InstalledApplication[]>,
) {
  const options: RequestInit = { cache: 'no-store', signal }
  const proof = await request<{ result: string }>(
    '/api/v1/apps/' +
      encodeURIComponent(id) +
      '/install-attempt/' +
      ref.attempt +
      '?digest=' +
      ref.digest,
    options,
  )
  if (proof?.result !== 'registered' && proof?.result !== 'rejected')
    return {
      message: 'Core has no confirmed registration for this request. Do not submit it again.',
      confirmed: false,
    }
  const rejected = proof.result === 'rejected'
  const history = rejected
    ? 'Core did not register this request. '
    : 'Core registered this request. '
  try {
    signal.throwIfAborted()
    const registry = await readRegistry()
    signal.throwIfAborted()
    const matches = registry.filter((app) => app.manifest.metadata.id === id)
    if (matches.length > 1) throw new Error()
    const [app] = matches
    if (rejected)
      return {
        message:
          history +
          (app
            ? 'An entry was listed separately. Review it in Settings.'
            : 'No entry was listed. Close and review the package before trying again.'),
        confirmed: true,
      }
    if (!app)
      return {
        message: history + 'At last check the application was no longer listed.',
        confirmed: true,
      }
    if (!app.digest || !app.status || !app.manifest.metadata.version) throw new Error()
    if (app.digest !== ref.digest || app.manifest.metadata.version !== ref.version)
      return { message: history + 'At last check a different package was listed.', confirmed: true }
    const status =
      app.status === 'failed'
        ? 'Startup or trust checks failed. Check Settings → Installed applications.'
        : app.status === 'running'
          ? 'Running.'
          : app.status === 'ready' &&
              !app.manifest.backend &&
              app.manifest.runtime.type !== 'container'
            ? 'Ready.'
            : 'Readiness not confirmed. Check Settings → Installed applications.'
    return { message: history + 'At last check the package matched. ' + status, confirmed: true }
  } catch {
    return {
      message: history + 'The current registry could not be confirmed. Check again.',
      confirmed: false,
    }
  }
}

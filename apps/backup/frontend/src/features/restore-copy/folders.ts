import { valid } from './paths'

export const pageSize = 100
export type Location = { path: string; offset: number; search: string }
export type Page = { folders: string[]; total: number; skipped: boolean }

function visible(path: string) {
  return (
    valid(path) &&
    !/[\p{Cs}\uFFFD]/u.test(path) &&
    !path.split('/').some((part) => part.startsWith('.'))
  )
}

export function decodePage(value: unknown, { path, offset }: Location): Page {
  const data = value as Record<string, unknown>
  const total = data?.total
  const entries = data?.entries
  if (
    typeof total !== 'number' ||
    !Number.isSafeInteger(total) ||
    total < 0 ||
    total > 50000 ||
    (offset !== 0 && offset >= total) ||
    data.offset !== offset ||
    data.limit !== pageSize ||
    !Array.isArray(entries) ||
    entries.length !== Math.min(pageSize, total - offset) ||
    Object.keys(data).some((k) => !['entries', 'offset', 'limit', 'total'].includes(k))
  )
    throw new Error()
  const seen = new Set<string>()
  const folders: string[] = []
  let skipped = false
  for (const item of entries) {
    const name: unknown = item?.name
    if (
      typeof name !== 'string' ||
      !name ||
      name.includes('/') ||
      name.startsWith('.') ||
      item.path !== (path ? path + '/' : '') + name ||
      seen.has(name) ||
      !['directory', 'file', 'symlink'].includes(item.kind)
    )
      throw new Error()
    seen.add(name)
    if (item.kind !== 'directory') continue
    if (visible(item.path)) folders.push(name)
    else skipped = true
  }
  return { folders, total, skipped }
}

export async function readFolders(location: Location, signal: AbortSignal) {
  const { path, offset, search } = location
  if (
    (path && !visible(path)) ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset >= 50000 ||
    offset % pageSize ||
    new TextEncoder().encode(search).length > 400 ||
    /[\p{Cc}\p{Cs}]/u.test(search)
  )
    throw new Error()
  const params = new URLSearchParams({
    path,
    sort: 'name',
    hidden: '0',
    offset: String(offset),
    limit: String(pageSize),
  })
  if (search) params.set('q', search)
  const url = '/api/apps/files/entries?' + params
  if (url.length > 8192) throw new Error()
  const reply = await fetch(url, {
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal,
  })
  if (reply.status !== 200) throw new Error()
  return decodePage(await reply.json(), location)
}

// HostContext exposes grants, not the signed-in subject. Only an administrator
// can run the existing Backup restore. Never retain the session response.
export async function confirmBrowser(signal: AbortSignal, owner?: string) {
  signal.throwIfAborted()
  const response = await fetch('/api/v1/session', {
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal,
  })
  if (response.status !== 200) throw new Error()
  const actor = await response.json()
  signal.throwIfAborted()
  if (
    actor?.role !== 'admin' ||
    typeof actor.id !== 'string' ||
    !actor.id.trim() ||
    (owner !== undefined && actor.id !== owner)
  )
    throw new Error()
  return actor.id as string
}

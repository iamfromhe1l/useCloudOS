import { planRoute } from '@/shared/api'

type SnapshotFile = {
  size: number
  entry: string
  revision: string
  directory: string
}
export type CopyPoint = { plan: string; snapshot: string; source: string; file?: SnapshotFile }
type Selection = CopyPoint & { target: string }

function route({ source, target }: Selection, mode: 'preview' | 'create') {
  return '/api/apps/files/restore-copy?' + new URLSearchParams({ mode, source, target })
}

const options = { credentials: 'same-origin', cache: 'no-store', redirect: 'error' } as const
const checksum = 'X-Usecloud-Copy-SHA256'
export class CopyRefused extends Error {}
const unknown = 'Creation was not confirmed. Check the destination in Files before trying again.'
function refusal(status: number) {
  switch (status) {
    case 409:
      return 'A file or folder already uses this name. Choose a different name.'
    case 401:
    case 403:
      return 'Check that your Files version supports restoring copies and you have write access to this Shared folder.'
    case 404:
    case 405:
      return 'Check that the folder exists and Files supports restoring copies.'
    case 507:
      return 'Files has insufficient space for the copy.'
    case 413:
      return 'The file exceeds the Files upload limit.'
    case 400:
      return 'Files rejected the destination or the transferred bytes.'
    default:
      return unknown
  }
}

export async function reviewCopy(selection: Selection, signal: AbortSignal) {
  const reply = await fetch(route(selection, 'preview'), { ...options, method: 'POST', signal })
  if (reply.status !== 200)
    throw new Error(
      reply.status >= 500 ? 'Files could not check the destination.' : refusal(reply.status),
    )
  const data = await reply.json()
  if (data?.source !== selection.source || data?.target !== selection.target)
    throw new Error('Files did not confirm this destination.')
}

async function verifiedFile({ plan, snapshot, source, file }: Selection, signal: AbortSignal) {
  signal.throwIfAborted()
  const params: Record<string, string> = file
    ? {
        snapshot,
        source: file.directory,
        copy: 'entry',
        file: '.',
        entry: file.entry,
        size: String(file.size),
        revision: file.revision,
      }
    : { snapshot, source, copy: '1' }
  const response = await fetch('/api/apps/backup/' + planRoute('restore', plan, params), {
    ...options,
    signal,
  })
  const hash = response.headers.get(checksum)
  const size = response.headers.get('Content-Length')
  const incomplete = new Error(
    'Backup could not verify the complete file. Nothing was sent to Files.',
  )
  if (
    response.status !== 200 ||
    !response.body ||
    response.headers.get('Content-Type') !== 'application/octet-stream' ||
    !hash ||
    !/^[0-9a-f]{64}$/.test(hash) ||
    !size ||
    !/^\d+$/.test(size) ||
    Number(size) > 8 * 1024 * 1024 ||
    (file && Number(size) !== file.size)
  ) {
    await response.body?.cancel().catch(() => undefined)
    if (response.status === 413)
      throw new Error('This file exceeds 8 MiB. Use Download restored file.')
    if (file)
      throw new Error(
        'Saved file unavailable or changed. Nothing was sent to Files. Check the restore point.',
      )
    throw incomplete
  }
  const bytes = new Uint8Array(Number(size))
  let offset = 0
  const reader = response.body.getReader()
  try {
    for (;;) {
      signal.throwIfAborted()
      const { done, value } = await reader.read()
      if (done) break
      if (offset + value.length > bytes.length) throw incomplete
      bytes.set(value, offset)
      offset += value.length
    }
    if (offset !== bytes.length) throw incomplete
  } finally {
    void reader.cancel().catch(() => undefined)
  }
  if (file) {
    const prefix = new TextEncoder().encode('usecloud-copy-v1\0')
    const payload = new Uint8Array(prefix.length + bytes.length)
    payload.set(prefix)
    payload.set(bytes, prefix.length)
    const digest = await crypto.subtle.digest('SHA-256', payload)
    if (
      Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('') !== hash
    )
      throw incomplete
  }
  return { bytes, hash }
}

export async function createCopy(selection: Selection, signal: AbortSignal, onWrite: () => void) {
  const { bytes, hash } = await verifiedFile(selection, signal)
  signal.throwIfAborted()
  onWrite()
  let reply: Response
  try {
    reply = await fetch(route(selection, 'create'), {
      ...options,
      signal,
      method: 'POST',
      body: bytes,
      headers: { [checksum]: hash, 'Content-Type': 'application/octet-stream' },
    })
  } catch {
    throw new Error(unknown)
  }
  if (reply.status !== 201) {
    const reason = refusal(reply.status)
    if (reason === unknown) throw new Error(unknown)
    throw new CopyRefused(reason)
  }
}

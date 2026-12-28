import type { FolderArchiveAdapter } from './folder'
import { crc32, MAX_TOTAL_BYTES } from './zip-store'

const overhead = 1024 * 1024
export class FolderArchiveError extends Error {}
const messages: Record<number, string> = {
  400: 'This folder request is not supported.',
  403: 'Shared read access is unavailable.',
  404: 'Folder or archive service unavailable.',
  409: 'The folder changed. Refresh it before trying again.',
  422: 'Some entries cannot be safely archived.',
  413: 'This folder exceeds the archive limits.',
  429: 'The server is busy. Try again later.',
  408: 'The server cancelled preparation.',
  504: 'Preparing the ZIP timed out.',
}
function invalid(): never {
  throw new FolderArchiveError('The ZIP could not be verified. Nothing was saved.')
}
function numberHeader(headers: Headers, name: string, max: number) {
  const raw = headers.get(name)
  if (!raw || !/^(0|[1-9][0-9]*)$/.test(raw) || Number(raw) > max) invalid()
  return Number(raw)
}

// Fold one scalar at a time to avoid contextual final sigma. Lower before
// upper expands both sharp-S forms. This also merges dotless i with I,
// conservatively rejecting a few more aliases than Go's default fold.
function siblingKey(name: string) {
  const stem = name.split('.', 1)[0]?.trim() ?? ''
  if (
    !name ||
    /[\p{Cc}\ufffd<>:"|?*\\]/u.test(name) ||
    /[. ]$/u.test(name) ||
    /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[0-9¹²³])$/iu.test(stem)
  )
    invalid()
  return Array.from(name.normalize('NFC'), (c) => c.toLowerCase().toUpperCase())
    .join('')
    .normalize('NFC')
}

function verify(
  bytes: Uint8Array<ArrayBuffer>,
  root: string,
  hidden: boolean,
  files: number,
  folders: number,
  total: number,
) {
  const view = new DataView(bytes.buffer)
  const u16 = (at: number) => view.getUint16(at, true)
  const u32 = (at: number) => view.getUint32(at, true)
  const end = bytes.length - 22
  const count = files + folders + 1
  const start = u32(end + 16)
  if (
    u32(end) !== 0x06054b50 ||
    u32(end + 4) !== 0 ||
    u16(end + 8) !== count ||
    u16(end + 10) !== count ||
    u16(end + 20) !== 0 ||
    start + u32(end + 12) !== end
  )
    invalid()
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
  const directories = new Set<string>()
  const members = new Set<string>()
  let offset = start,
    local = 0,
    logical = 0,
    dirs = 0
  for (let i = 0; i < count; i++) {
    if (
      offset + 46 > end ||
      u32(offset) !== 0x02014b50 ||
      // Go CreateHeader with zero OS and attributes. No Unix type bits,
      // DOS directory flag, symlinks or other extraction metadata.
      u16(offset + 4) !== 20 ||
      u16(offset + 6) !== 20 ||
      u16(local + 4) !== 20 ||
      u16(offset + 36) !== 0 ||
      u32(offset + 38) !== 0 ||
      u32(offset + 12) !== 33 << 16 ||
      u32(local + 10) !== 33 << 16 ||
      u16(offset + 10) !== 0 ||
      u32(offset + 30) !== 0 ||
      u16(offset + 34) !== 0 ||
      u16(local + 28) !== 0 ||
      u32(offset + 42) !== local ||
      u32(local) !== 0x04034b50
    )
      invalid()
    const flags = u16(offset + 8)
    const size = u32(offset + 24)
    const n = u16(offset + 28)
    const check = u32(offset + 16)
    if (
      u32(local + 14) !== 0 ||
      u32(local + 18) !== 0 ||
      u32(local + 22) !== 0 ||
      u16(local + 6) !== flags ||
      u16(local + 8) !== 0 ||
      u16(local + 26) !== n ||
      u32(offset + 20) !== size
    )
      invalid()
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + n))
    const dir = name.endsWith('/')
    const path = dir ? name.slice(0, -1) : name
    const parts = path.split('/')
    const leaf = parts.pop()!
    const parent = parts.join('/')
    const key = parent + '/' + siblingKey(leaf)
    // Go marks names outside printable ASCII through '}' as UTF-8.
    const expectedFlags = (/[^ -}]/u.test(name) ? 0x800 : 0) | (dir ? 0 : 8)
    if (
      flags !== expectedFlags ||
      name !== decoder.decode(bytes.subarray(local + 30, local + 30 + n)) ||
      members.has(key) ||
      leaf.startsWith('.upload-') ||
      (!hidden && leaf.startsWith('.')) ||
      (i === 0 ? path !== root || !dir : !directories.has(parent)) ||
      parts.length > (dir ? 32 : 33)
    )
      invalid()
    members.add(key)
    if (dir) {
      if (size) invalid()
      directories.add(path)
      dirs++
    }
    const data = local + 30 + n + u16(local + 28)
    const next = data + size
    if (next > start || crc32(bytes.subarray(data, next)) !== check) invalid()
    if (
      !dir &&
      (next + 16 > start ||
        u32(next) !== 0x08074b50 ||
        u32(next + 4) !== check ||
        u32(next + 8) !== size ||
        u32(next + 12) !== size)
    )
      invalid()
    local = dir ? next : next + 16
    logical += size
    offset += 46 + n + u16(offset + 30) + u16(offset + 32)
  }
  if (
    offset !== end ||
    local !== start ||
    !directories.has(root) ||
    dirs !== folders + 1 ||
    logical !== total
  )
    invalid()
}

export const folderArchive: FolderArchiveAdapter = {
  supportsHidden: true,
  async prepare(path, hidden, signal) {
    signal.throwIfAborted()
    if (path.split('/').some((s) => !s || s === '.' || s === '..' || s.startsWith('.upload-')))
      invalid()
    if (!hidden && path.split('/').some((part) => part.startsWith('.')))
      throw new FolderArchiveError('Select “Include hidden items” to export this hidden folder.')
    const response = await fetch('/api/apps/files/archive', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder: { path, hidden } }),
    })
    const reader = response.body?.getReader()
    try {
      if (response.status !== 200)
        throw new FolderArchiveError(
          messages[response.status] ?? 'Could not prepare the folder ZIP.',
        )
      const h = response.headers
      if (
        !reader ||
        h.get('content-type') !== 'application/zip' ||
        !/^attachment;\s*filename=(?:"folder\.zip"|folder\.zip)$/i.test(
          h.get('content-disposition') ?? '',
        )
      )
        invalid()
      const files = numberHeader(h, 'x-archive-files', 1024)
      const folders = numberHeader(h, 'x-archive-folders', 1024 - files)
      const logical = numberHeader(h, 'x-archive-bytes', MAX_TOTAL_BYTES)
      const length = numberHeader(h, 'content-length', logical + overhead)
      const crc = numberHeader(h, 'x-archive-crc32', 0xffffffff)
      if (length < logical + 22 + 76 * (files + folders + 1)) invalid()
      const bytes = new Uint8Array(length)
      let pos = 0
      for (;;) {
        signal.throwIfAborted()
        const part = await reader.read()
        if (part.done) break
        if (pos + part.value.length > length) invalid()
        bytes.set(part.value, pos)
        pos += part.value.length
      }
      signal.throwIfAborted()
      if (pos !== length || crc32(bytes) !== crc) invalid()
      verify(bytes, path.split('/').at(-1)!, hidden, files, folders, logical)
      return new Blob([bytes], { type: 'application/zip' })
    } finally {
      void reader?.cancel().catch(() => undefined)
    }
  },
}

export function folderError(reason: unknown) {
  return reason instanceof FolderArchiveError
    ? reason.message
    : 'Could not prepare or verify this folder. Check access and the size limit.'
}

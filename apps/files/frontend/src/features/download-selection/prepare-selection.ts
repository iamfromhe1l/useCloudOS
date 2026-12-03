import type { FileEntry } from '@/entities/file-entry'
import { contentURL } from '@/shared/api'

import { buildStoredZip, MAX_ENTRIES, MAX_TOTAL_BYTES } from './zip-store'
const encoder = new TextEncoder()
const forbidden = '<>:"/\\|?*'

function safeArchiveName(name: string) {
  const full = name.normalize('NFC')
  const basename = full.split('.')[0]?.trimEnd() ?? ''
  return (
    !!name &&
    name !== '.' &&
    name !== '..' &&
    !/[. ]$/.test(name) &&
    encoder.encode(name).length <= 255 &&
    !Array.from(name).some(
      (c) => c.charCodeAt(0) < 32 || c === '\u007f' || forbidden.includes(c),
    ) &&
    !/^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])$/i.test(basename)
  )
}

export function selectionZipPlan(selected: readonly FileEntry[]) {
  let total = 0
  const names = new Set<string>()
  if (selected.length > MAX_ENTRIES || selected.some(({ kind }) => kind !== 'file')) {
    return {
      total,
      error: 'Select up to 10 regular files, without folders or links.',
      selectionError: true,
    }
  }
  for (const { name, size } of selected) {
    const key = name.normalize('NFC').toLowerCase()
    if (!safeArchiveName(name) || names.has(key)) {
      return {
        total,
        error: 'The selection contains a name that cannot be safely placed in a ZIP.',
      }
    }
    names.add(key)
    if (!Number.isSafeInteger(size) || size < 0 || total + size > MAX_TOTAL_BYTES) {
      return { total, error: 'Select files totalling at most 32 MiB.' }
    }
    total += size
  }
  return { total, error: '' }
}

async function readFile(entry: FileEntry, signal: AbortSignal) {
  const response = await fetch(contentURL(entry.path), {
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal,
  })
  const changed = () => new Error('A file changed size. Refresh the folder and try again.')
  const cancel = async () => {
    await response.body?.cancel().catch(() => undefined)
  }
  if (response.status !== 200 || !response.body) {
    await cancel()
    throw new Error('A selected file could not be read. Refresh the folder and try again.')
  }
  const length = response.headers.get('content-length')
  if (
    length !== null &&
    !response.headers.get('content-encoding') &&
    Number(length) !== entry.size
  ) {
    await cancel()
    throw changed()
  }
  const bytes = new Uint8Array(entry.size)
  const reader = response.body.getReader()
  let offset = 0
  let done = false
  try {
    for (;;) {
      signal.throwIfAborted()
      const chunk = await reader.read()
      if (chunk.done) {
        done = true
        break
      }
      if (offset + chunk.value.byteLength > bytes.length) throw changed()
      bytes.set(chunk.value, offset)
      offset += chunk.value.byteLength
    }
    if (offset !== bytes.length) throw changed()
    return bytes
  } finally {
    if (!done) void reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}

export async function prepareSelectionZip(
  selected: readonly FileEntry[],
  signal: AbortSignal,
  onProgress: (completed: number) => void,
) {
  const { error } = selectionZipPlan(selected)
  if (error || !selected.length) throw new Error(error || 'Select at least one file.')
  const archive: { name: string; bytes: Uint8Array<ArrayBuffer> }[] = []
  for (const entry of selected) {
    signal.throwIfAborted()
    archive.push({ name: entry.name, bytes: await readFile(entry, signal) })
    onProgress(archive.length)
  }
  signal.throwIfAborted()
  return buildStoredZip(archive)
}

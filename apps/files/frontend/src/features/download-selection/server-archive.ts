import type { FileEntry } from '@/entities/file-entry'

import { selectionZipPlan } from './prepare-selection'
import { crc32 } from './zip-store'

export async function prepareServerArchive(files: readonly FileEntry[], signal: AbortSignal) {
  const { error, total } = selectionZipPlan(files)
  if (error || !files.length) throw new Error(error || 'Select at least one file.')
  const response = await fetch('/api/apps/files/archive', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ files: files.map(({ path, size }) => ({ path, size })) }),
  })
  const length = Number(response.headers.get('content-length'))
  const checksum = response.headers.get('x-archive-crc32')
  const invalid = () =>
    new Error(
      'The server did not return a complete ZIP. Refresh the folder or prepare it in this browser.',
    )
  if (
    response.status !== 200 ||
    !response.body ||
    response.headers.get('content-type') !== 'application/zip' ||
    !Number.isSafeInteger(length) ||
    length < total + 22 + 76 * files.length ||
    length > total + 8192 ||
    !checksum
  ) {
    await response.body?.cancel().catch(() => undefined)
    if (response.status === 404 || response.status === 405)
      throw new Error(
        'The server archive or a selected file is unavailable. Refresh the folder or prepare it in this browser.',
      )
    throw invalid()
  }
  const bytes = new Uint8Array(length)
  let offset = 0
  const reader = response.body.getReader()
  try {
    for (;;) {
      signal.throwIfAborted()
      const chunk = await reader.read()
      if (chunk.done) break
      if (offset + chunk.value.length > length) throw invalid()
      bytes.set(chunk.value, offset)
      offset += chunk.value.length
    }
  } finally {
    void reader.cancel().catch(() => undefined)
  }
  signal.throwIfAborted()
  const view = new DataView(bytes.buffer)
  if (
    offset !== length ||
    view.getUint32(0, true) !== 0x04034b50 ||
    view.getUint32(length - 22, true) !== 0x06054b50 ||
    view.getUint16(length - 12, true) !== files.length ||
    String(crc32(bytes)) !== checksum
  )
    throw invalid()
  return new Blob([bytes], { type: 'application/zip' })
}

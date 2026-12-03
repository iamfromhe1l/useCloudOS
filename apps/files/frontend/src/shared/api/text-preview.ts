import { contentURL } from './content-url'

export const TEXT_PREVIEW_LIMIT = 64 * 1024

const PREVIEW_EXTENSIONS = new Set(['txt', 'md', 'log', 'csv', 'json', 'yaml', 'yml'])

export function canPreviewText(entry: { name: string; kind: string; size: number }): boolean {
  if (entry.kind !== 'file') return false
  if (!Number.isSafeInteger(entry.size) || entry.size < 0 || entry.size > TEXT_PREVIEW_LIMIT)
    return false
  const dot = entry.name.lastIndexOf('.')
  if (dot < 0 || dot === entry.name.length - 1) return false
  return PREVIEW_EXTENSIONS.has(entry.name.slice(dot + 1).toLowerCase())
}

export class TextPreviewError extends Error {}

const ERR_TOO_LARGE = 'File is too large to preview'
const ERR_UNAVAILABLE = 'Preview is not available'
const ERR_NOT_TEXT = 'File does not look like plain text'

function isAllowedByte(b: number): boolean {
  if (b === 0x09 || b === 0x0a || b === 0x0d) return true
  if (b === 0x7f) return false
  return b >= 0x20
}

export async function readTextPreview(path: string, signal: AbortSignal): Promise<string> {
  const response = await fetch(contentURL(path), {
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal,
  })

  if (response.status !== 200) {
    cancelBody(response)
    throw new TextPreviewError(ERR_UNAVAILABLE)
  }

  const declared = response.headers.get('content-length')
  if (declared !== null) {
    const length = Number(declared)
    if (Number.isFinite(length) && length > TEXT_PREVIEW_LIMIT) {
      cancelBody(response)
      throw new TextPreviewError(ERR_TOO_LARGE)
    }
  }

  const body = response.body
  if (!body) return ''

  const reader = body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  function decode(value?: Uint8Array) {
    try {
      return decoder.decode(value, { stream: value !== undefined })
    } catch {
      throw new TextPreviewError(ERR_NOT_TEXT)
    }
  }
  const parts: string[] = []
  let total = 0
  let failed = false
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > TEXT_PREVIEW_LIMIT) {
        throw new TextPreviewError(ERR_TOO_LARGE)
      }
      for (const byte of value) {
        if (!isAllowedByte(byte)) {
          throw new TextPreviewError(ERR_NOT_TEXT)
        }
      }
      parts.push(decode(value))
    }
    parts.push(decode())
    return parts.join('')
  } catch (error) {
    failed = true
    throw error
  } finally {
    if (failed) {
      try {
        void reader.cancel().catch(() => undefined)
      } catch {
        /* best-effort */
      }
    }
    reader.releaseLock()
  }
}

function cancelBody(response: Response): void {
  try {
    const result = response.body?.cancel()
    if (result) result.catch(() => undefined)
  } catch {
    /* best-effort */
  }
}

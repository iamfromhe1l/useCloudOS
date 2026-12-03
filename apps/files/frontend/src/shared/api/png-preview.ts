import { contentURL } from './content-url'
import { validateStaticPNG } from './png-structure'

export const PNG_PREVIEW_LIMIT = 2 * 1024 * 1024

export function canPreviewPNG(entry: { name: string; kind: string; size: number }): boolean {
  return (
    entry.kind === 'file' &&
    entry.name.toLowerCase().endsWith('.png') &&
    Number.isSafeInteger(entry.size) &&
    entry.size > 0 &&
    entry.size <= PNG_PREVIEW_LIMIT
  )
}

export async function readPNGPreview(path: string, signal: AbortSignal): Promise<Blob> {
  const response = await fetch(contentURL(path), {
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal,
  })
  const body = response.body
  const length = Number(response.headers.get('content-length'))
  if (!body || response.status !== 200 || length > PNG_PREVIEW_LIMIT) {
    void body?.cancel().catch(() => undefined)
    throw new Error('Image preview is unavailable')
  }

  const bytes = new Uint8Array(PNG_PREVIEW_LIMIT)
  let size = 0
  const reader = body.getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (value.byteLength > PNG_PREVIEW_LIMIT - size) {
        throw new Error('Image is too large to preview')
      }
      bytes.set(value, size)
      size += value.byteLength
    }
    const contents = bytes.subarray(0, size)
    validateStaticPNG(contents)
    return new Blob([contents], { type: 'image/png' })
  } catch (error) {
    void reader.cancel().catch(() => undefined)
    throw error
  } finally {
    reader.releaseLock()
  }
}

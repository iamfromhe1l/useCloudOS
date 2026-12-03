import { contentURL } from './content-url'
import { validateJPEG } from './jpeg-structure'
import { validateStaticPNG } from './png-structure'

export const IMAGE_PREVIEW_LIMIT = 2 * 1024 * 1024

export type PreviewImageFormat = 'png' | 'jpeg'

export function previewImageFormat(entry: {
  name: string
  kind: string
  size: number
}): PreviewImageFormat | null {
  if (
    entry.kind !== 'file' ||
    !Number.isSafeInteger(entry.size) ||
    entry.size <= 0 ||
    entry.size > IMAGE_PREVIEW_LIMIT
  )
    return null
  const name = entry.name.toLowerCase()
  if (name.endsWith('.png')) return 'png'
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'jpeg'
  return null
}

export async function readImagePreview(
  path: string,
  format: PreviewImageFormat,
  signal: AbortSignal,
): Promise<Blob> {
  const response = await fetch(contentURL(path), {
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal,
  })
  const body = response.body
  const length = Number(response.headers.get('content-length'))
  if (!body || response.status !== 200 || length > IMAGE_PREVIEW_LIMIT) {
    void body?.cancel().catch(() => undefined)
    throw new Error('Image preview is unavailable')
  }

  const bytes = new Uint8Array(IMAGE_PREVIEW_LIMIT)
  let size = 0
  const reader = body.getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (value.byteLength > IMAGE_PREVIEW_LIMIT - size) {
        throw new Error('Image is too large to preview')
      }
      bytes.set(value, size)
      size += value.byteLength
    }
    const contents = bytes.subarray(0, size)
    if (format === 'png') validateStaticPNG(contents)
    else validateJPEG(contents)
    return new Blob([contents], { type: format === 'png' ? 'image/png' : 'image/jpeg' })
  } catch (error) {
    void reader.cancel().catch(() => undefined)
    throw error
  } finally {
    reader.releaseLock()
  }
}

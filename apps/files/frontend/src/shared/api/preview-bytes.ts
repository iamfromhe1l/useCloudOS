import { contentURL } from './content-url'

const messages = {
  interrupted: 'The preview was interrupted. Try again.',
  unavailable: 'Preview is not available. Close and refresh the folder to check access.',
  changed: 'The file size changed. Close and refresh the folder before previewing again.',
  large: 'File is too large to preview.',
  text: 'File does not look like plain text.',
  image: 'This file could not be displayed as a supported PNG or JPEG.',
  timeout: 'Loading timed out. Try again.',
}

export class PreviewError extends Error {
  readonly reason: keyof typeof messages
  constructor(reason: keyof typeof messages) {
    super(messages[reason])
    this.reason = reason
  }
}

// Compare decoded bytes, not the transfer length of a compressed response.
export async function previewBytes(
  path: string,
  signal: AbortSignal,
  limit: number,
  expected?: number,
) {
  const response = await fetch(contentURL(path), {
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal,
  })
  const body = response.body
  const declared = response.headers.get('content-length')
  const length =
    declared !== null && !response.headers.has('content-encoding') ? Number(declared) : undefined
  const reader = body?.getReader()
  try {
    if (response.status !== 200)
      throw new PreviewError(
        [408, 429, 500, 502, 503, 504].includes(response.status) ? 'interrupted' : 'unavailable',
      )
    if (!reader) throw new PreviewError('interrupted')
    if (length !== undefined && length > limit) throw new PreviewError('large')
    if (expected !== undefined && length !== undefined && length !== expected)
      throw new PreviewError('changed')
    const bytes = new Uint8Array(limit)
    let size = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > limit) throw new PreviewError('large')
      if (expected !== undefined && size > expected) throw new PreviewError('changed')
      bytes.set(value, size - value.byteLength)
    }
    if (length !== undefined && size !== length) throw new PreviewError('interrupted')
    if (expected !== undefined && size !== expected) throw new PreviewError('changed')
    return bytes.subarray(0, size)
  } catch (error) {
    void reader?.cancel().catch(() => undefined)
    throw error
  } finally {
    reader?.releaseLock()
  }
}

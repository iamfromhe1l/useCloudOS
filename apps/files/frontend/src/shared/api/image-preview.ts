import { validateJPEG } from './jpeg-structure'
import { validateStaticPNG } from './png-structure'
import { previewBytes, PreviewError } from './preview-bytes'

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
  expected?: number,
): Promise<Blob> {
  const contents = await previewBytes(path, signal, IMAGE_PREVIEW_LIMIT, expected)
  try {
    if (format === 'png') validateStaticPNG(contents)
    else validateJPEG(contents)
  } catch {
    throw new PreviewError('image')
  }
  return new Blob([contents], { type: format === 'png' ? 'image/png' : 'image/jpeg' })
}

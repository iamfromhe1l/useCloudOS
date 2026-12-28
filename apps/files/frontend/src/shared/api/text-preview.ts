import { previewBytes, PreviewError } from './preview-bytes'
export { PreviewError as TextPreviewError } from './preview-bytes'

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

function isAllowedByte(b: number): boolean {
  if (b === 0x09 || b === 0x0a || b === 0x0d) return true
  if (b === 0x7f) return false
  return b >= 0x20
}

export async function readTextPreview(path: string, signal: AbortSignal, expected?: number) {
  const bytes = await previewBytes(path, signal, TEXT_PREVIEW_LIMIT, expected)
  if (!bytes.every(isAllowedByte)) throw new PreviewError('text')
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new PreviewError('text')
  }
}

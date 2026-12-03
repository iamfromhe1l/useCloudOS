export type UploadItem = { file: File; path: string; error: string | null }

export const MAX_UPLOAD_SELECTION = 20
const MAX_BASENAME_BYTES = 255
const MAX_DESTINATION_BYTES = 4096
const RESERVED_PREFIX = '.upload-'

const INVALID_PATH_ERROR = 'This file name or path is not allowed.'
const DUPLICATE_ERROR = 'Another file with this name is already selected.'
const OVERSIZE_ERROR = 'This file exceeds the server upload limit.'

const encoder = new TextEncoder()
function utf8Length(value: string): number {
  return encoder.encode(value).length
}

function isInvalidDestination(path: string): boolean {
  if (path === '') return true
  if (utf8Length(path) > MAX_DESTINATION_BYTES) return true
  for (const segment of path.split('/')) {
    if (segment === '' || segment === '.' || segment === '..') return true
    if (utf8Length(segment) > MAX_BASENAME_BYTES) return true
    if (segment.startsWith(RESERVED_PREFIX)) return true
  }
  return ['\\', '%', '\0', '\r', '\n'].some((value) => path.includes(value))
}

export function planUploads(
  files: readonly File[],
  directory: string,
  maxFileBytes: number,
): UploadItem[] {
  if (files.length > MAX_UPLOAD_SELECTION) {
    throw new RangeError('Select up to 20 files at a time.')
  }
  const seen = new Set<string>()
  return files.map((file) => {
    const path = directory ? directory + '/' + file.name : file.name
    let error: string | null = null
    if (!file.name || file.name.includes('/') || isInvalidDestination(path)) {
      error = INVALID_PATH_ERROR
    } else if (file.size > maxFileBytes) {
      error = OVERSIZE_ERROR
    } else if (seen.has(path)) {
      error = DUPLICATE_ERROR
    }
    if (error === null) {
      seen.add(path)
    }
    return { file, path, error }
  })
}

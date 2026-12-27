import { isInvalidDestination, MAX_UPLOAD_SELECTION } from '@/shared/upload-path'

export { MAX_UPLOAD_SELECTION }
export type UploadItem = { file: File; path: string; error: string | null }

const INVALID_PATH_ERROR = 'This file name or path is not allowed.'
const DUPLICATE_ERROR = 'Another file with this name is already selected.'
const OVERSIZE_ERROR = 'This file exceeds the server upload limit.'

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

import { isInvalidDestination, MAX_UPLOAD_SELECTION } from '@/shared/upload-path'

export type Step = { path: string; relative: string; file?: File }
export type Plan = {
  destination: string
  root: string
  steps: Step[]
  bytes: number
  count: number
}

const invalid = 'Choose one folder with safe relative paths and at most 12 folder levels.'
const collision = 'Names overlap. Check file and folder names, including case and Unicode spelling.'

export function planFolder(files: ArrayLike<File>, destination: string, limit: number): Plan {
  if (!files.length) throw new Error('No files were returned. Empty folders cannot be uploaded.')
  if (files.length > MAX_UPLOAD_SELECTION) throw new Error('Choose a folder with at most 20 files.')
  if (!Number.isSafeInteger(limit) || limit <= 0) throw new Error('Upload limit unavailable.')
  const root = files[0]?.webkitRelativePath?.split('/')[0]
  if (!root) throw new Error(invalid)
  const paths = new Map<string, Step>()
  let bytes = 0
  for (const file of Array.from(files)) {
    const relative = file.webkitRelativePath
    const parts = relative?.split('/')
    const path = destination ? destination + '/' + relative : relative
    if (
      !(file instanceof File) ||
      !parts ||
      parts.length < 2 ||
      parts.length > 13 ||
      parts[0] !== root ||
      parts.at(-1) !== file.name ||
      isInvalidDestination(path) ||
      /[\p{Cc}\p{Cs}\p{Bidi_Control}]/u.test(path) ||
      /^[a-z]:/i.test(relative) ||
      !Number.isSafeInteger(file.size) ||
      file.size < 0
    )
      throw new Error(invalid)
    bytes += file.size
    if (!Number.isSafeInteger(bytes) || bytes > limit)
      throw new Error('Combined size exceeds the upload limit.')
    for (let n = 1; n <= parts.length; n++) {
      const name = parts.slice(0, n).join('/')
      const key = name.normalize('NFC').toLowerCase()
      const found = paths.get(key)
      if (found) {
        if (found.relative !== name || found.file || n === parts.length) throw new Error(collision)
        continue
      }
      paths.set(key, {
        relative: name,
        path: destination ? destination + '/' + name : name,
        file: n === parts.length ? file : undefined,
      })
      if (paths.size > 60) throw new Error('Choose at most 60 files and folders combined.')
    }
  }
  return { destination, root, steps: [...paths.values()], bytes, count: files.length }
}

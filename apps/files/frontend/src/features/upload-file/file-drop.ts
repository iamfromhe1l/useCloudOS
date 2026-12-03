import { MAX_UPLOAD_SELECTION } from './upload-plan'

const DIRECTORY_ERROR =
  'Folders cannot be uploaded here. Please use the Upload files button and select the files directly.'

const UNSUPPORTED_ENTRY_ERROR =
  'Some of the dropped items could not be recognized as regular files. Please use the Upload files button instead.'

const TOO_MANY_FILES_ERROR = `Too many files dropped (maximum ${MAX_UPLOAD_SELECTION}). Please use the Upload files button instead.`

export function isFileDrag(transfer: Pick<DataTransfer, 'types'> | null): boolean {
  if (!transfer || !transfer.types) {
    return false
  }
  return Array.from(transfer.types).some((type) => type === 'Files')
}

export function readDroppedFiles(transfer: DataTransfer): { files: File[]; error: string } {
  const files: File[] = []
  let fileItemCount = 0

  const items = Array.from(transfer.items ?? [])
  for (const item of items) {
    if (item.kind !== 'file') {
      continue
    }
    fileItemCount += 1
    if (fileItemCount > MAX_UPLOAD_SELECTION) {
      return { files: [], error: TOO_MANY_FILES_ERROR }
    }

    const entry = item.webkitGetAsEntry?.()
    if (!entry) {
      return { files: [], error: UNSUPPORTED_ENTRY_ERROR }
    }
    if (entry.isDirectory) {
      return { files: [], error: DIRECTORY_ERROR }
    }
    if (!entry.isFile) {
      return { files: [], error: UNSUPPORTED_ENTRY_ERROR }
    }

    const file = item.getAsFile()
    if (!file) {
      return { files: [], error: UNSUPPORTED_ENTRY_ERROR }
    }
    files.push(file)
  }

  return { files, error: !files.length && isFileDrag(transfer) ? UNSUPPORTED_ENTRY_ERROR : '' }
}

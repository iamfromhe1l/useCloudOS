import { planRoute } from '@/shared/api'

import type { PageIdentity } from './comparePage'

export const archiveName = 'snapshot-folder.tar'
const max = 9 * 1024 * 1024
const invalid = 'Folder archive could not be verified.'
export class FolderError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
  }
}

function folderRoute({ plan, snapshot, source, revision, folder }: PageIdentity) {
  // Both sentinels keep legacy services from exporting the whole snapshot.
  return planRoute('restore', plan, {
    snapshot,
    file: '.',
    pick: '.',
    subtree: folder,
    source,
    revision,
  })
}

export function canExportFolder(identity: PageIdentity) {
  // Search accepts decomposed names. The subtree gateway only accepts NFC.
  // Never rewrite a path to another name, even if it looks identical.
  return (
    identity.folder !== '' &&
    identity.folder.normalize() === identity.folder &&
    identity.source.normalize() === identity.source &&
    folderRoute(identity).split('?')[1]!.length <= 8192
  )
}

export async function readFolder(identity: PageIdentity, signal: AbortSignal) {
  const route = folderRoute(identity)
  const response = await fetch('/api/apps/backup/' + route, {
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'error',
    signal,
  })
  const { headers, status, body } = response
  const length = headers.get('Content-Length')
  if (
    status !== 200 ||
    !body ||
    headers.get('Content-Type') !== 'application/x-tar' ||
    !/^attachment; filename=(?:"snapshot-folder\.tar"|snapshot-folder\.tar)$/.test(
      headers.get('Content-Disposition') ?? '',
    ) ||
    !length ||
    !/^\d+$/.test(length) ||
    String(Number(length)) !== length ||
    Number(length) > max ||
    Number(length) < 1536 ||
    Number(length) % 512 !== 0
  ) {
    void body?.cancel().catch(() => {})
    throw new FolderError(
      status === 401 || status === 403
        ? 'Access denied.'
        : status === 409
          ? 'Snapshot changed or busy. Check the selected date.'
          : status === 413
            ? 'Folder exceeds download limits.'
            : status === 408 || status === 504
              ? 'Folder download timed out.'
              : status === 200
                ? invalid
                : 'Folder download unavailable.',
      status,
    )
  }
  // The service validates the subtree members. Only hand off a complete, bounded TAR.
  const bytes = new Uint8Array(Number(length))
  const reader = body.getReader()
  let offset = 0
  try {
    while (true) {
      signal.throwIfAborted()
      const { done, value } = await reader.read()
      if (done) break
      if (value.length > bytes.length - offset) throw new FolderError(invalid)
      bytes.set(value, offset)
      offset += value.length
    }
  } finally {
    void reader.cancel().catch(() => {})
  }
  if (
    offset !== bytes.length ||
    !bytes[0] ||
    new TextDecoder().decode(bytes.subarray(257, 262)) !== 'ustar' ||
    bytes.subarray(-1024).some(Boolean)
  )
    throw new FolderError(invalid)
  return new Blob([bytes], { type: 'application/x-tar' })
}

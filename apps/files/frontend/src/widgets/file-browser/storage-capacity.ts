import { formatBytes, type StorageRoot } from '@/entities/file-entry'

export type StorageCapacity =
  | { status: 'confirmed' | 'last-known'; availableBytes: number; totalBytes: number }
  | { status: 'unknown' }

export function storageCapacity(root: StorageRoot | undefined, failed: boolean): StorageCapacity {
  if (
    !root ||
    !Number.isFinite(root.totalBytes) ||
    root.totalBytes <= 0 ||
    !Number.isFinite(root.availableBytes) ||
    root.availableBytes < 0 ||
    root.availableBytes > root.totalBytes
  )
    return { status: 'unknown' }
  return {
    status: failed ? 'last-known' : 'confirmed',
    availableBytes: root.availableBytes,
    totalBytes: root.totalBytes,
  }
}

export function formatStorageCapacity(capacity: StorageCapacity): string {
  if (capacity.status === 'unknown') return 'Storage capacity unknown'
  return (
    (capacity.status === 'last-known' ? 'Last known: ' : '') +
    formatBytes(capacity.availableBytes) +
    ' available'
  )
}

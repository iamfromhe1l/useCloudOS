export {
  entriesRoute,
  type FileEntry,
  fileKeys,
  type StorageRoot,
  useEntries,
  useStorageRoot,
} from './queries'
export function formatBytes(n: number) {
  if (!Number.isFinite(n) || n < 0) return '—'
  if (n === 0) return '0 B'
  const index = Math.min(Math.floor(Math.log(n) / Math.log(1024)), 4)
  return `${(n / 1024 ** index).toLocaleString(undefined, { maximumFractionDigits: 1 })} ${['B', 'KiB', 'MiB', 'GiB', 'TiB'][index]}`
}
export { Destination } from './Destination'
export { allowed, eligible, parent } from './destination-path'
export { FileIcon } from './FileIcon'

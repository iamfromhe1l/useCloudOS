import { FolderPagination } from './FolderPagination'
import { formatStorageCapacity, type StorageCapacity } from './storage-capacity'

export function FolderFooter({
  total,
  search,
  unavailable,
  capacity,
  offset,
  busy,
  onChange,
}: {
  total: number
  search: string
  unavailable: boolean
  capacity: StorageCapacity
  offset: number
  busy: boolean
  onChange: (next: number) => void
}) {
  return (
    <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant pt-2 text-body-small text-on-surface-variant">
      <p role="status">
        {unavailable
          ? search
            ? 'Search this folder'
            : 'Shared storage'
          : search
            ? `${total} ${total === 1 ? 'match' : 'matches'}`
            : `${total} ${total === 1 ? 'item' : 'items'}`}
        {' · ' + formatStorageCapacity(capacity)}
      </p>
      <FolderPagination offset={offset} total={total} busy={busy} onChange={onChange} />
    </footer>
  )
}

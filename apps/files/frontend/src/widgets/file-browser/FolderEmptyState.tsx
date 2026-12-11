import { EmptyState, PillButton, RetryAction, Skeleton } from '@usecloud/ui'

export type StorageState = 'writable' | 'read-only' | 'unknown'

export function FolderEmptyState({
  offset,
  search,
  storageState,
  onRetry,
  onClearSearch,
}: {
  offset: number
  search: string
  storageState: StorageState
  onRetry: () => void
  onClearSearch: () => void
}) {
  if (offset > 0)
    return (
      <EmptyState
        title="No items on this page"
        message="Use Previous to go back to an earlier page."
      />
    )
  if (search)
    return (
      <EmptyState
        title="No matching items"
        message="No names match in this folder. Subfolders are not searched."
        action={
          <>
            <p className="mb-3 text-body-small [overflow-wrap:anywhere] text-on-surface-variant">
              Searched for “{search}”
            </p>
            <PillButton onClick={onClearSearch}>Show all items</PillButton>
          </>
        }
      />
    )
  if (storageState === 'unknown')
    return (
      <EmptyState
        title="No files here"
        message="Storage status is not available yet, so it is unclear whether files can be added here."
        action={<RetryAction onRetry={onRetry} />}
      />
    )
  if (storageState === 'writable')
    return (
      <EmptyState
        title="No files here"
        message="Choose Upload files to save a document from your device in this folder, or create a folder first."
      />
    )
  return (
    <EmptyState
      title="No files here"
      message="Shared storage is read-only, so files cannot be added here."
    />
  )
}

export function FolderLoadingState({ searching }: { searching: boolean }) {
  return (
    <div
      role="status"
      aria-label={searching ? 'Searching folder' : 'Reading folder'}
      className="space-y-3 py-5"
    >
      <p className="text-body-medium text-on-surface-variant">
        {searching ? 'Searching this folder…' : 'Reading this folder…'}
      </p>
      {[1, 2, 3, 4, 5].map((n) => (
        <Skeleton key={n} className="h-14 w-full" />
      ))}
    </div>
  )
}

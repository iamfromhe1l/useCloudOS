import { EmptyState, RetryAction } from '@usecloud/ui'

export type StorageState = 'writable' | 'read-only' | 'unknown'

export function FolderEmptyState({
  offset,
  search,
  storageState,
  onRetry,
}: {
  offset: number
  search: string
  storageState: StorageState
  onRetry: () => void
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
        message="Try another name or clear the search. Subfolders are not searched."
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
        message="Upload a file or create a folder to get started."
      />
    )
  return (
    <EmptyState
      title="No files here"
      message="Shared storage is read-only, so files cannot be added here."
    />
  )
}

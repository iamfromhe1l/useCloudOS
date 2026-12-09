import { EmptyState } from '@usecloud/ui'

export function FolderEmptyState({
  offset,
  search,
  writable,
}: {
  offset: number
  search: string
  writable: boolean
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
  return writable ? (
    <EmptyState title="No files here" message="Upload a file or create a folder to get started." />
  ) : (
    <EmptyState
      title="No files here"
      message="Shared storage is read-only, so files cannot be added here."
    />
  )
}

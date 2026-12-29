import { Skeleton } from '@usecloud/ui'

export function BackupPlanFeedback({
  pageError,
  loadError,
  error,
  loading,
}: {
  pageError?: string
  loadError: string
  error: string
  loading: boolean
}) {
  return (
    <>
      {pageError && (
        <p
          role="alert"
          className="rounded-shape-row bg-error-container p-3 text-body-medium text-on-error-container"
        >
          {pageError}
        </p>
      )}
      {loadError && (
        <p
          role="alert"
          className="rounded-shape-row bg-error-container p-3 text-body-medium text-on-error-container"
        >
          {loadError}
        </p>
      )}
      {loading && <Skeleton className="h-48 w-full rounded-shape-panel" />}
      {error && (
        <p
          role="alert"
          className="rounded-shape-row bg-error-container p-3 text-body-medium text-on-error-container"
        >
          {error}
        </p>
      )}
    </>
  )
}

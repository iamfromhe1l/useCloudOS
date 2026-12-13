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
        <p role="alert" className="text-error">
          {pageError}
        </p>
      )}
      {loadError && (
        <p role="alert" className="text-[var(--uc-error)]">
          {loadError}
        </p>
      )}
      {loading && <Skeleton className="h-48 w-full rounded-shape-panel" />}
      {error && (
        <p role="alert" className="text-[var(--uc-error)]">
          {error}
        </p>
      )}
    </>
  )
}

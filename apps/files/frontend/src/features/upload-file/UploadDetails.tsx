import { PillButton, Progress, StatusChip } from '@usecloud/ui'
import { useCallback, useRef } from 'react'

import { UploadDestination } from '@/shared/ui/UploadDestination'

import { UploadOutcome } from './UploadOutcome'
import type { Report, UploadReview } from './use-upload-review'

export function UploadDetails({
  path,
  reports,
  review,
  uploadedCount,
  progress,
  running,
}: {
  path: string
  reports: Report[]
  review: UploadReview
  uploadedCount: number
  progress?: { index: number; percent: number }
  running: boolean
}) {
  const region = useRef<HTMLDivElement>(null)
  const restoreFocus = useCallback((button: HTMLButtonElement | null) => {
    if (!button) return
    return () => {
      if (button.matches(':focus')) region.current?.focus()
    }
  }, [])
  /* eslint-disable jsx-a11y/no-noninteractive-tabindex -- The named scroll region must be keyboard focusable. */
  return (
    <div
      ref={region}
      role="region"
      aria-label="Upload details"
      tabIndex={0}
      className="-mx-1.5 min-h-0 space-y-3 overflow-y-auto px-1.5 focus-visible:outline-offset-[-2px]"
    >
      <UploadDestination path={path} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-title-medium tabular-nums">
          {uploadedCount} of {reports.length} uploaded
        </p>
        <span className="text-body-small text-on-surface-variant">
          {running && 'One at a time · '}No overwrites
        </span>
      </div>
      {!running && uploadedCount < reports.length && (
        <>
          {review.available ? (
            <PillButton
              ref={restoreFocus}
              tone={review.message ? 'neutral' : 'primary'}
              aria-disabled={review.checking}
              onClick={() => void review.check()}
            >
              Check destination
            </PillButton>
          ) : (
            <p>Destination unavailable or read-only. Retry is disabled.</p>
          )}
          <p aria-live="polite" className="text-body-small text-on-surface-variant empty:hidden">
            {review.message}
          </p>
        </>
      )}
      <ul
        aria-label="Upload results"
        className="divide-y divide-outline-variant rounded-shape-medium bg-surface-container px-3"
      >
        {reports.map(({ name, detail, state }, index) => (
          <li
            key={index}
            className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 py-2 text-body-small wrap-anywhere"
          >
            <div className="min-w-0 flex-1 basis-36 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <bdi className="min-w-0 flex-auto text-label-large whitespace-pre-wrap">{name}</bdi>
                {state === 'cancelled' ? (
                  <StatusChip>Not sent</StatusChip>
                ) : state === 'unknown' ? (
                  <StatusChip tone="warning">Outcome unknown</StatusChip>
                ) : state === 'error' ? (
                  <StatusChip tone="error">Failed</StatusChip>
                ) : (
                  <StatusChip tone={state === 'uploaded' ? 'success' : 'neutral'}>
                    {detail}
                  </StatusChip>
                )}
              </div>
              {(state === 'error' || state === 'unknown') && <p>{detail}</p>}
              {!running && state !== 'uploaded' && review.present(name) && (
                <p className="text-on-surface-variant">Name present</p>
              )}
            </div>
            {review.canRetry(reports[index]) && (
              <PillButton
                ref={restoreFocus}
                tone="neutral"
                aria-label={'Retry ' + name}
                aria-disabled={review.checking}
                onClick={() => void review.check(index)}
              >
                Retry
              </PillButton>
            )}
            {progress?.index === index && (
              <Progress label={'Uploading ' + name} value={progress.percent} />
            )}
          </li>
        ))}
      </ul>
      {!running && <UploadOutcome complete={uploadedCount === reports.length} />}
    </div>
  )
  /* eslint-enable jsx-a11y/no-noninteractive-tabindex */
}

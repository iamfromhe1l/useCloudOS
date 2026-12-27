import { PillButton, Progress } from '@usecloud/ui'
import { Dialog } from '@usecloud/ui/overlays'
import { useCallback, useRef } from 'react'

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
      className="min-h-0 space-y-3 overflow-y-auto focus-visible:outline-offset-[-2px]"
    >
      <Dialog.Description className="text-body-medium text-on-surface-variant">
        Files upload one at a time. Existing files are not replaced.
      </Dialog.Description>
      <p className="text-body-medium wrap-anywhere">
        Destination: Shared storage{path ? ' / ' + path : ''}
      </p>
      <p role="status" className="text-body-small">
        {uploadedCount} of {reports.length} uploaded
      </p>
      {!running && uploadedCount < reports.length && (
        <>
          {review.available ? (
            <PillButton
              ref={restoreFocus}
              tone="neutral"
              aria-disabled={review.checking}
              onClick={() => void review.check()}
            >
              Check destination
            </PillButton>
          ) : (
            <p>Destination unavailable or read-only. Retry is disabled.</p>
          )}
          <p aria-live="polite" className="text-body-small">
            {review.message}
          </p>
        </>
      )}
      <ul aria-label="Upload results" className="divide-y divide-outline-variant">
        {reports.map(({ name, detail, state }, index) => (
          <li key={index} className="space-y-1 py-2 text-body-small wrap-anywhere">
            <p>{name}</p>
            <p className="text-on-surface-variant">{detail}</p>
            {state === 'cancelled' && <p>Cancelled before sending</p>}
            {state === 'error' && <p>Failed</p>}
            {!running && state !== 'uploaded' && review.present(name) && (
              <p>Name present. Contents not verified.</p>
            )}
            {review.canRetry(reports[index]) && (
              <PillButton
                ref={restoreFocus}
                tone="neutral"
                aria-label={'Retry ' + name}
                aria-disabled={review.checking}
                onClick={() => void review.check(index)}
              >
                Retry upload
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

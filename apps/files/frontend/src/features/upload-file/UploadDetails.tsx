import { Progress } from '@usecloud/ui'
import { Dialog } from '@usecloud/ui/overlays'

import { UploadOutcome } from './UploadOutcome'

export function UploadDetails({
  path,
  reports,
  uploadedCount,
  progress,
  running,
}: {
  path: string
  reports: { name: string; detail: string }[]
  uploadedCount: number
  progress?: { index: number; percent: number }
  running: boolean
}) {
  /* eslint-disable jsx-a11y/no-noninteractive-tabindex -- The named scroll region must be keyboard focusable. */
  return (
    <div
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
      <ul aria-label="Upload results" className="divide-y divide-outline-variant">
        {reports.map(({ name, detail }, index) => (
          <li key={index} className="space-y-1 py-2 text-body-small wrap-anywhere">
            <p>{name}</p>
            <p className="text-on-surface-variant">{detail}</p>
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

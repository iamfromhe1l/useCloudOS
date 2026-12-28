import { Icon, PillButton, Spinner } from '@usecloud/ui'

import { contentURL, type PreviewImageFormat } from '@/shared/api'
import type { PreviewError } from '@/shared/api/preview-bytes'

export function PreviewNotice({
  state,
  kind,
  path,
  onRetry,
}: {
  state: { type: 'loading' } | { type: 'error'; error: PreviewError }
  kind: 'text' | PreviewImageFormat
  path: string
  onRetry: () => void
}) {
  if (state.type === 'loading')
    return (
      <p role="status" className="files-preview-notice flex items-center gap-2 text-body-medium">
        <span aria-hidden="true">
          <Spinner />
        </span>
        {kind === 'text' ? 'Loading preview…' : 'Loading image…'}
      </p>
    )
  if (state.type === 'error') {
    const { reason, message } = state.error
    return (
      <div className="files-preview-notice flex shrink-0 flex-col items-end gap-3">
        <div
          role="alert"
          className="w-full space-y-1 rounded-shape-panel bg-error-container p-3 wrap-anywhere text-on-error-container"
        >
          <p className="flex items-center gap-2 text-label-large">
            <Icon name="error" className="size-5 shrink-0" />
            {kind === 'text' ? 'Unable to preview text' : 'Unable to preview image'}
          </p>
          <p className="text-body-small">{message}</p>
        </div>
        {(reason === 'interrupted' || reason === 'timeout') && (
          <PillButton
            tone="primary"
            icon={<Icon name="refresh" className="size-5 shrink-0" />}
            onClick={onRetry}
          >
            Retry preview
          </PillButton>
        )}
        {(reason === 'text' || reason === 'image') && (
          <a
            className="inline-flex min-h-11 items-center text-primary underline"
            href={contentURL(path)}
            download
          >
            Download original
          </a>
        )}
      </div>
    )
  }
}

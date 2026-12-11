import { PillButton } from '@usecloud/ui'
import { useLayoutEffect, useRef } from 'react'

import type { FileEntry } from '@/entities/file-entry'
import { FileDetailsMetadata } from '@/features/entry-actions'

/** Read-only workspace panel; ordinary Tab navigation is never trapped. */
export function FileDetailsPanel({
  entry,
  close,
  focusRequest,
}: {
  entry: FileEntry
  close: () => void
  focusRequest: number
}) {
  const closeButton = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    closeButton.current?.focus({ preventScroll: true })
  }, [focusRequest])
  return (
    <aside
      aria-label="Entry details"
      className="files-detail-panel min-w-0 rounded-shape-large bg-surface-container p-4 text-on-surface"
    >
      <header className="mb-4 flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="files-detail-heading min-w-0 flex-1">
          <h3 className="text-title-medium font-semibold">Entry details</h3>
          <p className="text-body-small text-on-surface-variant">Shared storage</p>
        </div>
        <PillButton
          ref={closeButton}
          tone="quiet"
          onClick={close}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation()
              close()
            }
          }}
        >
          Close
        </PillButton>
      </header>
      <FileDetailsMetadata entry={entry} />
    </aside>
  )
}

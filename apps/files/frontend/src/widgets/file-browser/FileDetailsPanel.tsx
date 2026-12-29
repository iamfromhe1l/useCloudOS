import { PillButton } from '@usecloud/ui'
import { type ReactNode, useLayoutEffect, useRef } from 'react'

import type { FileEntry } from '@/entities/file-entry'
import { FileDetailsMetadata } from '@/features/entry-actions'

/** Read-only workspace panel; ordinary Tab navigation is never trapped. */
export function FileDetailsPanel({
  portal,
  entry,
  close,
  focusRequest,
  matches,
  usage,
  stale = false,
}: {
  portal: HTMLElement
  entry: FileEntry
  close: () => void
  focusRequest: number
  matches?: ReactNode
  usage?: ReactNode
  stale?: boolean
}) {
  const closeButton = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    closeButton.current?.focus({ preventScroll: true })
  }, [focusRequest])
  return (
    <aside
      aria-label="Entry details"
      data-entry-details
      className="files-detail-panel min-w-0 text-on-surface"
    >
      <header className="mb-4 flex min-w-0 flex-wrap items-start justify-between gap-2 border-b border-outline-variant pb-3">
        <div className="files-detail-heading min-w-0 flex-1">
          <h3 className="text-title-medium font-semibold">Entry details</h3>
          <p className="mt-1 text-body-small text-on-surface-variant">Shared storage</p>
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
      {stale && (
        <p role="status" className="mb-3 text-body-small">
          Last known details; current metadata is not confirmed.
        </p>
      )}
      <FileDetailsMetadata portal={stale ? undefined : portal} entry={entry} usage={usage} />
      {!stale && matches}
    </aside>
  )
}

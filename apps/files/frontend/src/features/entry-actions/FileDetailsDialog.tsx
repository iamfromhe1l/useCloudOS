import { PillButton } from '@usecloud/ui'
import { Dialog } from '@usecloud/ui/overlays'
import { type ReactNode, useRef } from 'react'

import type { FileEntry } from '@/entities/file-entry'

import { FileDetailsMetadata } from './FileDetailsMetadata'

interface Props {
  entry: FileEntry
  open: boolean
  matches?: ReactNode
  usage?: ReactNode
  stale?: boolean
  onClose: () => void
  portal: HTMLElement
  returnFocus: () => void
}

const contentClass =
  'files-details fixed z-100 flex min-w-0 flex-col gap-4 overflow-y-auto rounded-shape-overlay border border-outline-variant bg-surface-container-high p-4 text-on-surface'

export function FileDetailsDialog({
  entry,
  open,
  onClose,
  portal,
  returnFocus,
  matches,
  usage,
  stale = false,
}: Props) {
  const closeButton = useRef<HTMLButtonElement>(null)
  const closeRequested = useRef(false)
  const onOpenChange = (next: boolean) => {
    if (!next) {
      closeRequested.current = true
      onClose()
    }
  }
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal container={portal}>
        <Dialog.Overlay className="fixed inset-0 z-90 bg-scrim/60" />
        <Dialog.Content
          aria-modal="true"
          data-entry-details
          className={contentClass}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            closeButton.current?.focus()
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            if (closeRequested.current) returnFocus()
          }}
        >
          <header className="flex shrink-0 flex-wrap items-start justify-between gap-2">
            <div className="files-detail-heading min-w-0 flex-1">
              <Dialog.Title className="text-title-large font-semibold">Entry details</Dialog.Title>
              <Dialog.Description className="text-body-small text-on-surface-variant">
                Shared storage
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <PillButton ref={closeButton} tone="quiet">
                Close
              </PillButton>
            </Dialog.Close>
          </header>
          {stale && (
            <p role="status" className="text-body-small">
              Last known details; current metadata is not confirmed.
            </p>
          )}
          <FileDetailsMetadata portal={stale ? undefined : portal} entry={entry} usage={usage} />
          {!stale && matches}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

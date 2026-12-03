import { PillButton } from '@usecloud/ui'
import { Dialog } from '@usecloud/ui/overlays'
import { useRef } from 'react'

import { type FileEntry, formatBytes } from '@/entities/file-entry'

interface Props {
  entry: FileEntry
  open: boolean
  onClose: () => void
  portal: HTMLElement
  returnFocus: () => void
}

const kindLabels: Record<FileEntry['kind'], string> = {
  file: 'File',
  directory: 'Folder',
  symlink: 'Symbolic link',
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

const contentClass =
  'fixed top-1/2 left-1/2 z-100 max-h-[85dvh] w-[min(90vw,480px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-shape-extra-large border border-outline-variant bg-surface-container-high p-6 text-on-surface'

export function FileDetailsDialog({ entry, open, onClose, portal, returnFocus }: Props) {
  const closeButton = useRef<HTMLButtonElement>(null)
  const onOpenChange = (next: boolean) => {
    if (!next) onClose()
  }
  const modified = new Date(entry.modifiedAt)
  const modifiedValid = !Number.isNaN(modified.getTime())
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal container={portal}>
        <Dialog.Overlay className="fixed inset-0 z-90 bg-scrim/60" />
        <Dialog.Content
          aria-modal="true"
          className={contentClass}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            closeButton.current?.focus()
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            returnFocus()
          }}
        >
          <Dialog.Title className="text-title-large font-semibold">Entry details</Dialog.Title>
          <Dialog.Description className="text-body-small text-on-surface-variant">
            Metadata for this entry in Shared storage.
          </Dialog.Description>
          <dl className="mt-5 space-y-3 text-body-medium">
            <div>
              <dt className="text-label-medium text-on-surface-variant">Name</dt>
              <dd className="wrap-anywhere">{entry.name}</dd>
            </div>
            <div>
              <dt className="text-label-medium text-on-surface-variant">Relative path</dt>
              <dd className="wrap-anywhere">{entry.path}</dd>
            </div>
            <div>
              <dt className="text-label-medium text-on-surface-variant">Kind</dt>
              <dd>{kindLabels[entry.kind]}</dd>
            </div>
            <div>
              <dt className="text-label-medium text-on-surface-variant">Size</dt>
              <dd>{entry.kind === 'file' ? formatBytes(entry.size) : 'Not applicable'}</dd>
            </div>
            <div>
              <dt className="text-label-medium text-on-surface-variant">Modified</dt>
              <dd>
                {modifiedValid ? (
                  <time dateTime={modified.toISOString()}>{dateFormat.format(modified)}</time>
                ) : (
                  'Unavailable'
                )}
              </dd>
            </div>
          </dl>
          <div className="mt-5 flex justify-end">
            <Dialog.Close asChild>
              <PillButton ref={closeButton} tone="quiet">
                Close
              </PillButton>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

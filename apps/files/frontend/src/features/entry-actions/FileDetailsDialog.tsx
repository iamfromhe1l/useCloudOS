import { PillButton } from '@usecloud/ui'
import { Dialog } from '@usecloud/ui/overlays'
import { useRef } from 'react'

import { type FileEntry, FileIcon, formatBytes } from '@/entities/file-entry'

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
  'files-details fixed z-100 flex min-w-0 flex-col gap-4 overflow-y-auto rounded-shape-large border border-outline-variant bg-surface-container-high p-4 text-on-surface'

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
          <header className="flex shrink-0 flex-wrap items-start justify-between gap-2">
            <div className="files-detail-heading min-w-0 flex-1">
              <Dialog.Title className="text-title-large font-semibold">Entry details</Dialog.Title>
              <Dialog.Description className="text-body-small text-on-surface-variant">
                Metadata for this entry in Shared storage.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <PillButton ref={closeButton} tone="quiet">
                Close
              </PillButton>
            </Dialog.Close>
          </header>
          <dl className="min-w-0 divide-y divide-outline-variant text-body-medium">
            <div className="min-w-0 space-y-1 pb-3">
              <dt className="text-label-medium text-on-surface-variant">Name</dt>
              <dd className="files-detail-name flex min-w-0 items-center gap-3 font-semibold wrap-anywhere">
                <span className="files-detail-icon grid size-14 shrink-0 place-items-center rounded-shape-medium bg-primary-container text-on-primary-container">
                  <FileIcon name={entry.name} directory={entry.kind === 'directory'} />
                </span>
                <span className="min-w-0 wrap-anywhere">{entry.name}</span>
              </dd>
            </div>
            <div className="min-w-0 space-y-1 py-3">
              <dt className="text-label-medium text-on-surface-variant">Relative path</dt>
              <dd className="wrap-anywhere">{entry.path}</dd>
            </div>
            <div className="min-w-0 space-y-1 py-3">
              <dt className="text-label-medium text-on-surface-variant">Kind</dt>
              <dd>{kindLabels[entry.kind]}</dd>
            </div>
            <div className="min-w-0 space-y-1 py-3">
              <dt className="text-label-medium text-on-surface-variant">Size</dt>
              <dd>{entry.kind === 'file' ? formatBytes(entry.size) : 'Not applicable'}</dd>
            </div>
            <div className="min-w-0 space-y-1 py-3">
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
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

import { ActionGroup, Button, buttonClassName } from '@usecloud/ui'
import { type ReactNode, useRef, useState } from 'react'

import { type FileEntry, FileIcon, formatBytes } from '@/entities/file-entry'
import { canPreviewText, contentURL, previewImageFormat } from '@/shared/api'

import { FilePreviewDialog } from './FilePreviewDialog'

function FileReadActions({ entry, portal }: { entry: FileEntry; portal: HTMLElement }) {
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const kind = canPreviewText(entry) ? 'text' : previewImageFormat(entry)
  return (
    <ActionGroup aria-label="File access" className="files-read-actions">
      {kind && (
        <>
          <Button tone="primary" ref={trigger} onClick={() => setOpen(true)}>
            Preview {kind === 'text' ? 'text' : 'image'}
          </Button>
          <FilePreviewDialog
            open={open}
            kind={kind}
            name={entry.name}
            size={entry.size}
            path={entry.path}
            modifiedAt={entry.modifiedAt}
            portal={portal}
            onClose={() => setOpen(false)}
            returnFocus={() => trigger.current?.focus()}
          />
        </>
      )}
      <a
        download
        href={contentURL(entry.path)}
        className={buttonClassName({ tone: kind ? 'neutral' : 'primary' })}
      >
        Download
      </a>
    </ActionGroup>
  )
}

const kindLabels: Record<FileEntry['kind'], string> = {
  file: 'File',
  directory: 'Folder',
  symlink: 'Symbolic link',
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export function FileDetailsMetadata({
  entry,
  usage,
  portal,
}: {
  portal?: HTMLElement
  entry: FileEntry
  usage?: ReactNode
}) {
  const modified = new Date(entry.modifiedAt)
  const modifiedValid = !Number.isNaN(modified.getTime())
  return (
    <>
      <dl className="files-properties min-w-0 text-body-medium">
        <div className="min-w-0 space-y-1 pb-3">
          <dt className="sr-only">Name</dt>
          <dd className="files-detail-name flex min-w-0 items-center gap-3 font-semibold wrap-anywhere">
            <FileIcon
              name={entry.name}
              directory={entry.kind === 'directory'}
              size="details"
              className="files-detail-icon"
            />
            <bdi className="min-w-0 text-title-medium wrap-anywhere whitespace-pre-wrap">
              {entry.name}
            </bdi>
          </dd>
        </div>
        {entry.path !== entry.name && (
          <div className="min-w-0 space-y-1 py-3">
            <dt className="text-label-medium text-on-surface-variant">Relative path</dt>
            <dd className="wrap-anywhere whitespace-pre-wrap">
              <bdi>{entry.path}</bdi>
            </dd>
          </div>
        )}
        <div className="files-kind min-w-0 space-y-1 py-3">
          <dt className="text-label-medium text-on-surface-variant">Kind</dt>
          <dd>{kindLabels[entry.kind]}</dd>
        </div>
        <div
          className={
            entry.kind === 'file'
              ? 'files-file-size min-w-0 space-y-1 py-3'
              : 'min-w-0 space-y-1 py-3'
          }
        >
          <dt className="text-label-medium text-on-surface-variant">Size</dt>
          <dd>
            {entry.kind === 'file'
              ? formatBytes(entry.size)
              : entry.kind === 'directory'
                ? (usage ?? 'Unavailable')
                : 'Not applicable'}
          </dd>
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
      {portal && entry.kind === 'file' && (
        <FileReadActions
          key={JSON.stringify([entry.path, entry.modifiedAt, entry.size])}
          entry={entry}
          portal={portal}
        />
      )}
    </>
  )
}

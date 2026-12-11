import { type FileEntry, FileIcon, formatBytes } from '@/entities/file-entry'

const kindLabels: Record<FileEntry['kind'], string> = {
  file: 'File',
  directory: 'Folder',
  symlink: 'Symbolic link',
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export function FileDetailsMetadata({ entry }: { entry: FileEntry }) {
  const modified = new Date(entry.modifiedAt)
  const modifiedValid = !Number.isNaN(modified.getTime())
  return (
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
  )
}

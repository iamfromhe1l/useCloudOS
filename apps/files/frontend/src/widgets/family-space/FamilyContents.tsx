import { EmptyState, ErrorState, Icon, LoadingState, PillButton } from '@usecloud/ui'
import type { ReactNode, Ref } from 'react'

import { FileIcon, formatBytes } from '@/entities/file-entry'

import { ContentOutcome, FamilyAddControls } from './FamilyAddControls'
import type { ContentChange, FamilyEntry, FamilyFolderView } from './types'

export function FamilyContents({
  selected,
  contentsHeading,
  discovery,
  filtered,
  change,
  onRetry,
  onUp,
  onOpenDirectory,
  onDownload,
  onCreate,
  onUpload,
  onPageChange,
}: {
  selected: FamilyFolderView
  change: ContentChange
  onRetry: () => void
  onUp: () => void
  onOpenDirectory: (entry: FamilyEntry) => void
  onDownload: (entry: FamilyEntry) => void
  onCreate: (name: string) => void
  onUpload: (file: File) => void
  contentsHeading?: Ref<HTMLHeadingElement>
  discovery?: ReactNode
  filtered?: boolean
  onPageChange?: (offset: number) => void
}) {
  const { path, entries, folder, page } = selected
  const pending = change.status === 'pending'
  return (
    <section aria-label="Folder contents" className="min-w-0 space-y-3">
      <h4 ref={contentsHeading} tabIndex={-1} className="text-title-medium">
        Folder contents
      </h4>
      {path && (
        <p className="text-body-small wrap-anywhere">
          Location: {folder.name} / {path}
        </p>
      )}
      {path && (
        <PillButton
          tone="quiet"
          icon={<Icon name="arrowBack" className="size-5" />}
          disabled={pending}
          onClick={onUp}
        >
          Up one folder
        </PillButton>
      )}
      {discovery}
      <ContentOutcome change={change} />
      {entries.status === 'loading' ? (
        <LoadingState message="Reading folder contents…" />
      ) : entries.status === 'error' ? (
        <ErrorState
          title="Folder contents unavailable"
          message={entries.message}
          action={<PillButton onClick={onRetry}>Retry</PillButton>}
        />
      ) : (
        <>
          {folder.canAdd && (
            <FamilyAddControls change={change} create={onCreate} upload={onUpload} />
          )}
          <p className="text-body-small text-on-surface-variant">
            Download files to view them on your device.
          </p>
          {entries.value.length === 0 ? (
            <EmptyState
              title={
                page && page.total > 0
                  ? 'No entries on this page'
                  : filtered
                    ? 'No matching names'
                    : 'This folder is empty'
              }
              message={
                filtered
                  ? 'Change your search or clear it to see all entries.'
                  : 'No entries in the confirmed list.'
              }
            />
          ) : (
            <ul aria-label="Entries" className="space-y-2">
              {entries.value.map((entry) => (
                <li
                  key={entry.path}
                  className="flex min-w-0 flex-wrap items-center gap-3 rounded-shape-medium bg-surface-container p-3"
                >
                  <FileIcon name={entry.name} directory={entry.kind === 'folder'} />
                  <span className="min-w-0 flex-[1_1_6rem] text-body-medium wrap-anywhere">
                    <bdi>{entry.name}</bdi>
                    {entry.size !== undefined && (
                      <span className="block text-body-small text-on-surface-variant">
                        {formatBytes(entry.size)}
                      </span>
                    )}
                    {entry.modifiedAt && (
                      <time
                        dateTime={entry.modifiedAt}
                        className="block text-body-small text-on-surface-variant"
                      >
                        {new Date(entry.modifiedAt).toLocaleString()}
                      </time>
                    )}
                  </span>
                  {entry.kind === 'folder' ? (
                    <PillButton
                      tone="quiet"
                      aria-label={'Open folder ' + entry.name}
                      disabled={pending}
                      onClick={() => onOpenDirectory(entry)}
                    >
                      Open folder
                    </PillButton>
                  ) : entry.kind === 'file' ? (
                    <>
                      <PillButton
                        tone="quiet"
                        aria-label={'Download ' + entry.name}
                        onClick={() => onDownload(entry)}
                      >
                        Download
                      </PillButton>
                    </>
                  ) : (
                    <p className="text-body-small">Not available in this view</p>
                  )}
                </li>
              ))}
            </ul>
          )}
          {page && onPageChange && (page.total > page.limit || page.offset > 0) && (
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-body-small">
                {entries.value.length > 0
                  ? `Showing ${page.offset + 1}–${Math.min(page.offset + page.limit, page.total)} of ${page.total}`
                  : `${page.total} total entries`}
              </p>
              <PillButton
                disabled={pending || page.offset === 0}
                onClick={() => onPageChange(Math.max(0, page.offset - page.limit))}
              >
                Previous page
              </PillButton>
              <PillButton
                disabled={pending || page.offset + page.limit >= page.total}
                onClick={() => onPageChange(page.offset + page.limit)}
              >
                Next page
              </PillButton>
            </div>
          )}
        </>
      )}
    </section>
  )
}

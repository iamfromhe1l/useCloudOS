import { EmptyState, ErrorState, Icon, LoadingState, PillButton } from '@usecloud/ui'

import { FileIcon } from '@/entities/file-entry'

import { ContentOutcome, FamilyAddControls } from './FamilyAddControls'
import type { ContentChange, FamilyEntry, FamilyFolderView } from './types'

export function FamilyContents({
  selected,
  change,
  onRetry,
  onUp,
  onOpenDirectory,
  onOpenDocument,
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
  onOpenDocument: (entry: FamilyEntry) => void
  onDownload: (entry: FamilyEntry) => void
  onCreate: (name: string) => void
  onUpload: (file: File) => void
  onPageChange?: (offset: number) => void
}) {
  const { path, entries, folder, page } = selected
  const pending = change.status === 'pending'
  return (
    <section aria-label="Folder contents" className="min-w-0 space-y-3">
      <h4 className="text-title-medium">Folder contents</h4>
      <p className="text-body-small wrap-anywhere">
        Location: {folder.name}
        {path ? ' / ' + path : ''}
      </p>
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
            Open uses the browser attachment response and may download the file. No in-app preview
            is provided.
          </p>
          {entries.value.length === 0 ? (
            <EmptyState
              title={page && page.total > 0 ? 'No entries on this page' : 'This folder is empty'}
              message="No entries in the confirmed list."
            />
          ) : (
            <ul aria-label="Entries" className="space-y-2">
              {entries.value.map((entry) => (
                <li
                  key={entry.path}
                  className="flex min-w-0 flex-wrap items-center gap-3 rounded-shape-medium bg-surface-container p-3"
                >
                  <FileIcon name={entry.name} directory={entry.kind === 'folder'} />
                  <span className="min-w-0 flex-1 text-body-medium wrap-anywhere">
                    {entry.name}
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
                        aria-label={'Open ' + entry.name}
                        onClick={() => onOpenDocument(entry)}
                      >
                        Open
                      </PillButton>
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

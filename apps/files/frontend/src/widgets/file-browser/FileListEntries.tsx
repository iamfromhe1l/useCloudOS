import { useId } from 'react'

import { type FileEntry, FileIcon, formatBytes } from '@/entities/file-entry'
import { EntryActions } from '@/features/entry-actions'

type SortDirection = 'asc' | 'desc'

interface SortMeta {
  column: 'name' | 'size' | 'modified' | null
  direction: SortDirection
  description: string
}

// Mirrors the fixed-direction ordering the Files backend applies per sort key:
// directories always come first, then the selected key in its fixed direction.
const SORT_META: Record<string, SortMeta> = {
  name: {
    column: 'name',
    direction: 'asc',
    description: 'Sorted by name, folders first, then A to Z',
  },
  size: {
    column: 'size',
    direction: 'desc',
    description: 'Sorted by size, folders first, then largest first',
  },
  modified: {
    column: 'modified',
    direction: 'desc',
    description: 'Sorted by modified, folders first, then newest first',
  },
  type: { column: null, direction: 'asc', description: 'Sorted by type, folders first' },
}

const DEFAULT_SORT_META: SortMeta = {
  column: 'name',
  direction: 'asc',
  description: 'Sorted by name, folders first, then A to Z',
}

function entrySummary(entry: FileEntry) {
  return entry.kind === 'file'
    ? formatBytes(entry.size)
    : entry.kind === 'directory'
      ? 'Folder'
      : 'Symbolic link'
}

function SortArrow({ direction }: { direction: SortDirection }) {
  return (
    <span
      aria-hidden="true"
      className={
        direction === 'asc'
          ? 'inline-block size-0 border-x-4 border-b-[6px] border-x-transparent border-b-current'
          : 'inline-block size-0 border-x-4 border-t-[6px] border-x-transparent border-t-current'
      }
    />
  )
}

function ColumnLabel({
  label,
  active,
  direction,
}: {
  label: string
  active: boolean
  direction: SortDirection
}) {
  return (
    <span
      className={
        active
          ? 'flex items-center gap-1.5 font-medium text-on-surface'
          : 'flex items-center gap-1.5'
      }
    >
      {label}
      {active ? <SortArrow direction={direction} /> : null}
    </span>
  )
}

export function FileListEntries({
  entries,
  navigate,
  writable,
  portal,
  layout,
  selectionDisabled,
  sort,
  entrySelected,
  openEntry,
  onDetails,
}: {
  entries: FileEntry[]
  navigate: (path: string) => void
  writable: boolean
  portal: HTMLElement
  layout: 'list' | 'grid'
  selectionDisabled?: boolean
  sort: string
  entrySelected: (path: string) => boolean
  openEntry: (entry: FileEntry, button: HTMLButtonElement) => void
  onDetails: (entry: FileEntry, returnFocus: () => void) => void
}) {
  const sortDescriptionId = useId()
  const sortMeta = SORT_META[sort] ?? DEFAULT_SORT_META
  return (
    <div className="files-list-body min-w-0">
      {layout === 'list' && (
        <div
          aria-hidden="true"
          className="files-list-head px-3 py-3 text-label-large text-on-surface-variant"
        >
          <ColumnLabel
            label="Name"
            active={sortMeta.column === 'name'}
            direction={sortMeta.direction}
          />
          <ColumnLabel
            label="Size"
            active={sortMeta.column === 'size'}
            direction={sortMeta.direction}
          />
          <ColumnLabel
            label="Modified"
            active={sortMeta.column === 'modified'}
            direction={sortMeta.direction}
          />
          <span />
        </div>
      )}
      <span id={sortDescriptionId} className="sr-only">
        {sortMeta.description}
      </span>
      <ul
        aria-label="Files and folders"
        aria-describedby={sortDescriptionId}
        className={
          layout === 'grid'
            ? 'files-grid grid min-w-0 gap-3 py-3'
            : 'files-list-items min-w-0 space-y-1'
        }
      >
        {entries.map((entry) => (
          <EntryActions
            key={entry.path}
            entry={entry}
            open={() => navigate(entry.path)}
            writable={writable}
            portal={portal}
            onDetails={(returnFocus) => onDetails(entry, returnFocus)}
          >
            {(menu) =>
              layout === 'grid' ? (
                <li
                  className="group relative min-w-0 rounded-shape-panel-inner border border-transparent bg-surface-container-low hover:bg-surface-container data-[selected=true]:border-secondary/30 data-[selected=true]:bg-selection data-[selected=true]:text-on-selection"
                  data-selected={entrySelected(entry.path)}
                >
                  <button
                    aria-label={entry.name}
                    aria-pressed={entrySelected(entry.path)}
                    disabled={selectionDisabled}
                    onClick={(event) => openEntry(entry, event.currentTarget)}
                    className="flex min-h-11 w-full min-w-0 flex-col items-center gap-2 rounded-shape-panel-inner px-3 pt-10 pb-3 text-center"
                  >
                    <FileIcon
                      name={entry.name}
                      directory={entry.kind === 'directory'}
                      size="grid"
                    />
                    <span className="w-full min-w-0">
                      <span
                        className="files-filename block text-body-medium font-medium wrap-anywhere"
                        title={entry.name}
                      >
                        {entry.name}
                      </span>
                      <span className="block text-body-small wrap-anywhere text-on-surface-variant group-data-[selected=true]:text-on-selection">
                        {entrySummary(entry)}
                      </span>
                    </span>
                  </button>
                  <span className="absolute top-1 right-1 grid min-h-11 min-w-11 place-items-center">
                    {menu}
                  </span>
                </li>
              ) : (
                <li
                  className="files-list-item group flex min-w-0 items-center gap-2 px-3 hover:bg-surface-container-high data-[selected=true]:bg-selection data-[selected=true]:text-on-selection"
                  data-selected={entrySelected(entry.path)}
                >
                  <button
                    aria-label={entry.name}
                    aria-pressed={entrySelected(entry.path)}
                    disabled={selectionDisabled}
                    onClick={(event) => openEntry(entry, event.currentTarget)}
                    className="files-list-row grid min-h-14 min-w-0 flex-1 items-center py-2 text-left"
                  >
                    <span className="files-list-identity flex min-w-0 items-center gap-3">
                      <FileIcon name={entry.name} directory={entry.kind === 'directory'} />
                      <span className="min-w-0">
                        <span
                          className="files-filename block text-body-medium font-medium wrap-anywhere"
                          title={entry.name}
                        >
                          {entry.name}
                        </span>
                        <span className="files-list-compact-meta block text-body-small text-on-surface-variant group-data-[selected=true]:text-on-selection">
                          {entrySummary(entry)}
                        </span>
                      </span>
                    </span>
                    <span className="files-list-desktop-meta text-body-medium text-on-surface-variant group-data-[selected=true]:text-on-selection">
                      {entry.kind === 'file' ? formatBytes(entry.size) : '—'}
                    </span>
                    <time
                      dateTime={entry.modifiedAt}
                      title={new Date(entry.modifiedAt).toLocaleString()}
                      className="files-list-desktop-meta text-body-medium text-on-surface-variant group-data-[selected=true]:text-on-selection"
                    >
                      {new Date(entry.modifiedAt).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </time>
                  </button>
                  {menu}
                </li>
              )
            }
          </EntryActions>
        ))}
      </ul>
    </div>
  )
}

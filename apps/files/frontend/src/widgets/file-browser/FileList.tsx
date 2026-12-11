import { useId, useState } from 'react'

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

export function FileList({
  entries,
  navigate,
  writable,
  portal,
  layout = 'list',
  selection,
  sort = 'name',
}: {
  entries: FileEntry[]
  navigate: (path: string) => void
  writable: boolean
  portal: HTMLElement
  layout?: 'list' | 'grid'
  selection?:
    { paths: ReadonlySet<string>; onToggle: (path: string) => void; disabled: boolean } | undefined
  sort?: string
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const sortDescriptionId = useId()
  const sortMeta = SORT_META[sort] ?? DEFAULT_SORT_META
  function entrySelected(path: string) {
    return selection ? selection.paths.has(path) : selected === path
  }
  const openEntry = (entry: FileEntry) => {
    if (selection) {
      selection.onToggle(entry.path)
      return
    }
    setSelected(entry.path)
    if (entry.kind === 'directory') navigate(entry.path)
  }
  return (
    <div className="min-w-0">
      {layout === 'list' && (
        <div
          aria-hidden="true"
          className="hidden grid-cols-[minmax(0,1fr)_7rem_12rem_3rem] gap-4 border-b border-outline-variant px-3 py-3 text-label-medium text-on-surface-variant sm:grid"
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
            ? 'grid min-w-0 grid-cols-2 gap-3 py-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-7'
            : 'min-w-0 py-1'
        }
      >
        {entries.map((entry) => (
          <EntryActions
            key={entry.path}
            entry={entry}
            open={() => navigate(entry.path)}
            writable={writable}
            portal={portal}
          >
            {(menu) =>
              layout === 'grid' ? (
                <li
                  className="group relative min-w-0 rounded-shape-medium border border-transparent hover:bg-surface-container data-[selected=true]:border-secondary/30 data-[selected=true]:bg-secondary-container data-[selected=true]:text-on-secondary-container"
                  data-selected={entrySelected(entry.path)}
                >
                  <button
                    aria-label={entry.name}
                    aria-pressed={entrySelected(entry.path)}
                    disabled={selection?.disabled}
                    onClick={() => openEntry(entry)}
                    className="flex min-h-11 w-full min-w-0 flex-col items-center gap-2 rounded-shape-medium px-3 pt-4 pb-3 text-center"
                  >
                    <span className="grid size-12 shrink-0 place-items-center rounded-shape-medium bg-surface-container-high text-primary">
                      <FileIcon name={entry.name} directory={entry.kind === 'directory'} />
                    </span>
                    <span className="w-full min-w-0">
                      <span className="block truncate text-body-medium" title={entry.name}>
                        {entry.name}
                      </span>
                      <span className="block truncate text-body-small text-on-surface-variant">
                        {entry.kind === 'file' ? formatBytes(entry.size) : entry.kind}
                      </span>
                    </span>
                  </button>
                  <span className="absolute top-1 right-1 grid min-h-11 min-w-11 place-items-center">
                    {menu}
                  </span>
                </li>
              ) : (
                <li
                  className="group flex min-w-0 items-center gap-1 rounded-shape-small border border-transparent px-1.5 hover:bg-surface-container data-[selected=true]:border-secondary/30 data-[selected=true]:bg-secondary-container data-[selected=true]:text-on-secondary-container sm:gap-2 sm:px-2"
                  data-selected={entrySelected(entry.path)}
                >
                  <button
                    aria-label={entry.name}
                    aria-pressed={entrySelected(entry.path)}
                    disabled={selection?.disabled}
                    onClick={() => openEntry(entry)}
                    className="grid min-h-16 min-w-0 flex-1 grid-cols-[minmax(0,1fr)] items-center gap-x-4 text-left sm:min-h-14 sm:grid-cols-[minmax(0,1fr)_7rem_12rem]"
                  >
                    <span className="flex min-w-0 items-center gap-2 sm:gap-3">
                      <span className="grid size-8 shrink-0 place-items-center rounded-shape-small bg-surface-container-high text-primary sm:size-10">
                        <FileIcon name={entry.name} directory={entry.kind === 'directory'} />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-body-medium" title={entry.name}>
                          {entry.name}
                        </span>
                        <span className="block text-body-small text-on-surface-variant sm:hidden">
                          {entry.kind === 'file' ? formatBytes(entry.size) : entry.kind}
                        </span>
                      </span>
                    </span>
                    <span className="hidden text-body-small text-on-surface-variant sm:block">
                      {entry.kind === 'file' ? formatBytes(entry.size) : '—'}
                    </span>
                    <time
                      dateTime={entry.modifiedAt}
                      title={new Date(entry.modifiedAt).toLocaleString()}
                      className="hidden text-body-small text-on-surface-variant sm:block"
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

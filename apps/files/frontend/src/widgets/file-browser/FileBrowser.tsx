import { usePermission } from '@usecloud/app-sdk/react'
import { ErrorState, PillButton, Skeleton } from '@usecloud/ui'
import { useRef, useState } from 'react'

import { formatBytes, useEntries, useStorageRoot } from '@/entities/file-entry'
import { CreateFolder } from '@/features/create-folder'
import { UploadFile } from '@/features/upload-file'

import { FileList } from './FileList'
import { FileSearch } from './FileSearch'
import { FileSelectionBar } from './FileSelectionBar'
import { FileViewMenu } from './FileViewMenu'
import { FolderEmptyState, type StorageState } from './FolderEmptyState'
import { FolderNavigation } from './FolderNavigation'
import { useFolderNavigation } from './use-folder-navigation'

export function FileBrowser({ portal }: { portal: HTMLElement }) {
  const { path, canGoBack, canGoForward, navigate, navigateFromEntry, stepHistory, locationRef } =
    useFolderNavigation(resetFolderView)
  const [sort, setSort] = useState('name')
  const [layout, setLayout] = useState<'list' | 'grid'>('list')
  const [hidden, setHidden] = useState(false)
  const [offset, setOffset] = useState(0)
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  const [selection, setSelection] = useState<Set<string> | null>(null)
  const dropTarget = useRef<HTMLDivElement>(null)
  const selectionToggle = useRef<HTMLButtonElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const root = useStorageRoot()
  const entries = useEntries(path, sort, hidden, offset, search)
  const canRead = usePermission('storage.shared.read')
  const canWrite = usePermission('storage.shared.write')
  const writable = canWrite && !!root.data?.writable
  // Unknown storage (root pending or failed) must not be described as read-only.
  const storageState: StorageState =
    root.isError || !root.data
      ? 'unknown'
      : root.data.writable && canWrite
        ? 'writable'
        : 'read-only'
  function resetFolderView() {
    setOffset(0)
    setDraft('')
    setSearch('')
    setSelection(null)
  }
  function submitSearch(query: string) {
    if (query === search && offset === 0) {
      void entries.refetch()
    }
    setSearch(query)
    setOffset(0)
    setSelection(null)
  }
  function clearSearch() {
    setDraft('')
    submitSearch('')
    searchInput.current?.focus()
  }
  if (!canRead)
    return (
      <ErrorState message="Shared storage permission is required. Ask an administrator to review Files permissions." />
    )
  const total = entries.data?.total ?? 0
  const visible = entries.data?.entries ?? []
  const selectionDisabled = entries.isPlaceholderData || entries.isError
  const selected = selection ? visible.filter((entry) => selection.has(entry.path)) : []
  function toggleEntry(path: string) {
    if (selectionDisabled) return
    setSelection((current) => {
      if (!current) return current
      const next = new Set(current)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }
  return (
    <div
      ref={dropTarget}
      className="relative flex h-full min-h-0 min-w-0 flex-col bg-surface-container-low"
    >
      <header className="shrink-0 space-y-2 border-b border-outline-variant bg-surface-container-low px-3 py-2 sm:px-5 lg:flex lg:items-center lg:gap-4 lg:space-y-0">
        {/* At 200% zoom the toolbar's max-content exceeds the row; without a
            minimum the breadcrumb div collapses to zero and its scroll rail
            paints over the search field. */}
        <div className="min-w-0 lg:min-w-40 lg:flex-1">
          <FolderNavigation
            portal={portal}
            path={path}
            navigate={navigate}
            canGoBack={canGoBack}
            canGoForward={canGoForward}
            back={() => stepHistory('back')}
            forward={() => stepHistory('forward')}
            locationRef={locationRef}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FileSearch
            draft={draft}
            activeQuery={search}
            onDraftChange={setDraft}
            onSearch={submitSearch}
            onClear={clearSearch}
            inputRef={searchInput}
          />
          <CreateFolder path={path} disabled={!writable} portal={portal} />
          <UploadFile
            key={path}
            path={path}
            writable={writable}
            startDisabled={entries.isPending || entries.isError}
            max={root.data?.maxUploadBytes ?? 0}
            portal={portal}
            dropTarget={dropTarget}
          />
          <PillButton
            ref={selectionToggle}
            tone="quiet"
            aria-pressed={selection !== null}
            disabled={selection === null && (visible.length === 0 || selectionDisabled)}
            onClick={() => setSelection((current) => (current ? null : new Set()))}
          >
            Select items
          </PillButton>
          <FileViewMenu
            layout={layout}
            setLayout={setLayout}
            sort={sort}
            setSort={(value) => {
              setSort(value)
              setOffset(0)
              setSelection(null)
            }}
            hidden={hidden}
            setHidden={(value) => {
              setHidden(value)
              setOffset(0)
              setSelection(null)
            }}
          />
        </div>
      </header>
      {selection && (
        <FileSelectionBar
          portal={portal}
          selected={selected}
          visible={visible}
          writable={writable}
          maxFileBytes={root.data?.maxUploadBytes ?? 0}
          visibleCount={visible.length}
          disabled={selectionDisabled}
          onSelectAll={() => setSelection(new Set(visible.map((entry) => entry.path)))}
          onClear={() => setSelection(new Set())}
          onExit={() => {
            setSelection(null)
            selectionToggle.current?.focus()
          }}
        />
      )}
      <div className="min-h-0 flex-1 overflow-auto px-2 sm:px-5" aria-busy={entries.isFetching}>
        {!writable && root.data && (
          <p role="status" className="py-3 text-body-small text-on-surface-variant">
            Read-only storage. Write permission is required to change files.
          </p>
        )}
        {root.isError && <ErrorState message={root.error.message} />}
        {entries.isPending && (
          <div
            role="status"
            aria-label={search ? 'Searching folder' : 'Reading folder'}
            className="space-y-3 py-5"
          >
            <p className="text-body-medium text-on-surface-variant">
              {search ? 'Searching this folder…' : 'Reading this folder…'}
            </p>
            {[1, 2, 3, 4, 5].map((n) => (
              <Skeleton key={n} className="h-14 w-full" />
            ))}
          </div>
        )}
        {entries.isError && (
          <ErrorState
            message={entries.error.message}
            action={<PillButton onClick={() => entries.refetch()}>Retry</PillButton>}
          />
        )}
        {entries.data && !entries.isError && visible.length === 0 && (
          <div className="py-6 sm:py-12">
            <FolderEmptyState
              offset={offset}
              search={search}
              storageState={storageState}
              onRetry={() => void root.refetch()}
              onClearSearch={clearSearch}
            />
          </div>
        )}
        {visible.length > 0 && (
          <FileList
            layout={layout}
            selection={
              selection
                ? { paths: selection, onToggle: toggleEntry, disabled: selectionDisabled }
                : undefined
            }
            entries={visible}
            navigate={navigateFromEntry}
            writable={writable && !entries.isPlaceholderData}
            portal={portal}
            sort={sort}
          />
        )}
      </div>
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-outline-variant bg-surface-container-low px-4 py-2 text-body-small text-on-surface-variant">
        <p role="status">
          {entries.isPending || entries.isError
            ? search
              ? 'Search this folder'
              : 'Shared storage'
            : search
              ? `${total} ${total === 1 ? 'match' : 'matches'}`
              : `${total} ${total === 1 ? 'item' : 'items'}`}
          {root.data ? ' · ' + formatBytes(root.data.availableBytes) + ' available' : ''}
        </p>
        {(offset > 0 || total > 100) && (
          <div className="flex gap-2">
            <PillButton
              tone="quiet"
              disabled={offset === 0 || entries.isFetching}
              onClick={() => {
                setOffset(Math.max(0, offset - 100))
                setSelection(null)
              }}
            >
              Previous
            </PillButton>
            <PillButton
              tone="quiet"
              disabled={offset + 100 >= total || entries.isFetching}
              onClick={() => {
                setOffset(offset + 100)
                setSelection(null)
              }}
            >
              Next
            </PillButton>
          </div>
        )}
      </footer>
    </div>
  )
}

import { usePermission } from '@usecloud/app-sdk/react'
import { EmptyState, ErrorState, PillButton, Skeleton } from '@usecloud/ui'
import { useReducer, useRef, useState } from 'react'

import { formatBytes, useEntries, useStorageRoot } from '@/entities/file-entry'
import { CopySelection } from '@/features/copy-selection'
import { CreateFolder } from '@/features/create-folder'
import { UploadFile } from '@/features/upload-file'

import { FileList } from './FileList'
import { FileSearch } from './FileSearch'
import { FileSelectionBar } from './FileSelectionBar'
import { FileViewMenu } from './FileViewMenu'
import { initialFolderHistory, reduceFolderHistory } from './folder-history'
import { FolderNavigation } from './FolderNavigation'

export function FileBrowser({ portal }: { portal: HTMLElement }) {
  const [history, dispatch] = useReducer(reduceFolderHistory, initialFolderHistory)
  const path = history.paths[history.index] ?? ''
  const canGoBack = history.index > 0
  const canGoForward = history.index < history.paths.length - 1
  const [sort, setSort] = useState('name')
  const [layout, setLayout] = useState<'list' | 'grid'>('list')
  const [hidden, setHidden] = useState(false)
  const [offset, setOffset] = useState(0)
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  const [selection, setSelection] = useState<Set<string> | null>(null)
  const selectionToggle = useRef<HTMLButtonElement>(null)
  const root = useStorageRoot()
  const entries = useEntries(path, sort, hidden, offset, search)
  const canRead = usePermission('storage.shared.read')
  const canWrite = usePermission('storage.shared.write')
  const writable = canWrite && !!root.data?.writable
  function resetFolderView() {
    setOffset(0)
    setDraft('')
    setSearch('')
    setSelection(null)
  }
  function navigate(value: string) {
    if (value === path) return
    dispatch({ type: 'visit', path: value })
    resetFolderView()
  }
  function stepHistory(type: 'back' | 'forward') {
    if (type === 'back' ? !canGoBack : !canGoForward) return
    dispatch({ type })
    resetFolderView()
  }
  function submitSearch(query: string) {
    if (query === search && offset === 0) {
      void entries.refetch()
    }
    setSearch(query)
    setOffset(0)
    setSelection(null)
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
    <div className="flex h-full min-h-0 min-w-0 flex-col bg-surface-container-low">
      <header className="shrink-0 space-y-2 border-b border-outline-variant bg-surface-container-low px-3 py-2 sm:px-5 lg:flex lg:items-center lg:gap-4 lg:space-y-0">
        <div className="min-w-0 lg:flex-1">
          <FolderNavigation
            portal={portal}
            path={path}
            navigate={navigate}
            canGoBack={canGoBack}
            canGoForward={canGoForward}
            back={() => stepHistory('back')}
            forward={() => stepHistory('forward')}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
          <FileSearch
            draft={draft}
            activeQuery={search}
            onDraftChange={setDraft}
            onSearch={submitSearch}
          />
          <CreateFolder path={path} disabled={!writable} portal={portal} />
          <UploadFile
            path={path}
            disabled={!writable}
            max={root.data?.maxUploadBytes ?? 0}
            portal={portal}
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
          selectedPaths={selected.map(({ path }) => path)}
          duplicateFiles={
            writable ? (
              <CopySelection
                portal={portal}
                selected={selected}
                visible={visible}
                disabled={selectionDisabled}
                maxFileBytes={root.data?.maxUploadBytes ?? 0}
              />
            ) : null
          }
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
      <div className="min-h-0 flex-1 overflow-auto px-3 sm:px-5" aria-busy={entries.isFetching}>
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
          <div className="py-12">
            <EmptyState
              title={
                offset > 0
                  ? 'No items on this page'
                  : search
                    ? 'No matching items'
                    : 'No files here'
              }
              message={
                offset > 0
                  ? 'Use Previous to go back to an earlier page.'
                  : search
                    ? 'Try another name or clear the search. Subfolders are not searched.'
                    : 'Upload a file or create a folder to get started.'
              }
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
            navigate={navigate}
            writable={writable && !entries.isPlaceholderData}
            portal={portal}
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

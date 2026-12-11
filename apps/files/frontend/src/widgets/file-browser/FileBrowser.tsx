import { usePermission } from '@usecloud/app-sdk/react'
import { ActionGroup, ErrorState, PillButton } from '@usecloud/ui'
import { useRef, useState } from 'react'

import { formatBytes, useEntries, useStorageRoot } from '@/entities/file-entry'
import { CreateFolder } from '@/features/create-folder'
import { UploadFile } from '@/features/upload-file'

import { FileList } from './FileList'
import { FileSearch } from './FileSearch'
import { FileSelectionBar } from './FileSelectionBar'
import { FileStorageLocations } from './FileStorageLocations'
import { FileViewMenu } from './FileViewMenu'
import { FolderEmptyState, FolderLoadingState, type StorageState } from './FolderEmptyState'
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
    <FileList
      context={JSON.stringify([path, search, sort, hidden, offset])}
      stale={entries.isError || entries.isPlaceholderData}
      fallback={locationRef}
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
      workspace={dropTarget}
      busy={entries.isFetching}
      startSidebar={<FileStorageLocations path={path} navigate={navigate} />}
      bodyHeader={
        <header className="files-toolbar">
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
          <div className="files-command-row flex min-w-0 flex-wrap items-center gap-2">
            <FileSearch
              draft={draft}
              activeQuery={search}
              onDraftChange={setDraft}
              onSearch={submitSearch}
              onClear={clearSearch}
              inputRef={searchInput}
            />
            <ActionGroup
              aria-label="File commands"
              className="files-command-set min-w-0 items-center"
            >
              <UploadFile
                key={path}
                path={path}
                writable={writable}
                startDisabled={entries.isPending || entries.isError}
                max={root.data?.maxUploadBytes ?? 0}
                portal={portal}
                dropTarget={dropTarget}
              />
              <CreateFolder path={path} disabled={!writable} portal={portal} />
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
            </ActionGroup>
          </div>
        </header>
      }
      bodyFooter={
        <>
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
          <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant pt-2 text-body-small text-on-surface-variant">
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
        </>
      }
    >
      {(entries.isPlaceholderData || (entries.isError && visible.length > 0)) && (
        <p role="status" className="py-2 text-body-small text-on-surface-variant">
          Showing last known entries; the current folder contents are not confirmed.
        </p>
      )}
      {!writable && root.data && (
        <p role="status" className="py-3 text-body-small text-on-surface-variant">
          Read-only storage. Write permission is required to change files.
        </p>
      )}
      {root.isError && <ErrorState message={root.error.message} />}
      {entries.isPending && <FolderLoadingState searching={!!search} />}
      {entries.isError && (
        <ErrorState
          message={entries.error.message}
          action={<PillButton onClick={() => entries.refetch()}>Retry</PillButton>}
        />
      )}
      {entries.data && !entries.isError && visible.length === 0 && (
        <div className="py-12">
          <FolderEmptyState
            offset={offset}
            search={search}
            storageState={storageState}
            onRetry={() => void root.refetch()}
            onClearSearch={clearSearch}
          />
        </div>
      )}
    </FileList>
  )
}

import { usePermission } from '@usecloud/app-sdk/react'
import { ActionGroup, ErrorState, PillButton } from '@usecloud/ui'
import { useRef, useState } from 'react'

import { CreateFolder } from '@/features/create-folder'
import { UploadFile } from '@/features/upload-file'
import { UploadFolder } from '@/features/upload-folder'

import { FileList } from './FileList'
import { FileLocationRow } from './FileLocationRow'
import { FileSelectionBar } from './FileSelectionBar'
import { FileViewMenu } from './FileViewMenu'
import { FolderEmptyState, FolderLoadingState, type StorageState } from './FolderEmptyState'
import { FolderFooter } from './FolderFooter'
import { canPinInbox, SessionInbox } from './SessionInbox'
import { useFolderNavigation } from './use-folder-navigation'
import { useFolderView } from './use-folder-view'
import { useSharedFolders } from './use-shared-folders'

export function FileBrowser({ portal }: { portal: HTMLElement }) {
  const canRead = usePermission('storage.shared.read')
  if (!canRead)
    return (
      <ErrorState message="Shared storage permission is required. Ask an administrator to review Files permissions." />
    )
  return <SharedBrowser portal={portal} />
}

function SharedBrowser({ portal }: { portal: HTMLElement }) {
  const view = useFolderView()
  const navigation = useFolderNavigation(view.resetFolderView)
  const {
    sort,
    hidden,
    setSort,
    setHidden,
    offset,
    setOffset,
    draft,
    setDraft,
    search,
    submitSearch,
    clearSearch,
    searchInput,
    selection,
    setSelection,
    toggleEntry,
    resetFolderView,
  } = view
  const [inbox, setInbox] = useState('')
  const {
    path,
    canGoBack,
    canGoForward,
    navigate,
    navigateFromEntry,
    stepHistory,
    up,
    locationRef,
  } = navigation
  const [layout, setLayout] = useState<'list' | 'grid'>('list')
  const dropTarget = useRef<HTMLDivElement>(null)
  const selectionToggle = useRef<HTMLButtonElement>(null)
  const { root, entries, visible, checkingFavorite, capacity, sidebar, compactFavorites } =
    useSharedFolders(view, navigation, inbox)
  const canWrite = usePermission('storage.shared.write')
  const currentFolder = canPinInbox(path, search, offset, root, entries)
  const uploadProps = { path, portal, max: root.data?.maxUploadBytes ?? 0 }
  const writable = canWrite && !!root.data?.writable && !checkingFavorite
  // Unknown storage (root pending or failed) must not be described as read-only.
  const storageState: StorageState =
    root.isError || !root.data ? 'unknown' : writable ? 'writable' : 'read-only'
  const total = checkingFavorite ? 0 : (entries.data?.total ?? 0)
  const selectionDisabled = checkingFavorite || entries.isPlaceholderData || entries.isError
  const selected = selection ? visible.filter((entry) => selection.has(entry.path)) : []
  return (
    <FileList
      context={JSON.stringify([path, search, sort, hidden, offset])}
      hidden={hidden}
      usageAvailable={!root.isError && !!root.data && !selection}
      stale={selectionDisabled}
      fallback={locationRef}
      layout={layout}
      selection={
        selection
          ? {
              paths: selection,
              onToggle: (path) => {
                if (!selectionDisabled) toggleEntry(path)
              },
              disabled: selectionDisabled,
            }
          : undefined
      }
      entries={visible}
      navigate={navigateFromEntry}
      writable={writable && !entries.isPlaceholderData}
      portal={portal}
      sort={sort}
      workspace={dropTarget}
      busy={entries.isFetching}
      startSidebar={sidebar}
      compactFavorites={compactFavorites}
      bodyHeader={
        <header className="files-toolbar">
          <FileLocationRow
            navigation={{
              portal,
              path,
              navigate,
              canGoBack,
              canGoForward,
              back: () => stepHistory('back'),
              forward: () => stepHistory('forward'),
              up,
              locationRef,
            }}
            search={{
              draft,
              activeQuery: search,
              onDraftChange: setDraft,
              onSearch: (query) => submitSearch(query, entries.refetch),
              onClear: () => clearSearch(entries.refetch),
              inputRef: searchInput,
            }}
          />
          <ActionGroup
            aria-label="File commands"
            className="files-command-set min-w-0 items-center"
          >
            <UploadFile
              key={path}
              {...uploadProps}
              writable={writable}
              startDisabled={entries.isPending || entries.isError}
              dropTarget={dropTarget}
            />
            <UploadFolder
              key={'folder:' + path}
              {...uploadProps}
              disabled={storageState !== 'writable' || !entries.data || selectionDisabled}
            />
            <CreateFolder path={path} disabled={!writable} portal={portal} />
            <PillButton
              ref={selectionToggle}
              tone="neutral"
              shape="pill"
              aria-pressed={selection !== null}
              disabled={selection === null && (visible.length === 0 || selectionDisabled)}
              onClick={() => setSelection((current) => (current ? null : new Set()))}
            >
              Select items
            </PillButton>
            <FileViewMenu
              pinInbox={!inbox && currentFolder ? () => setInbox(path) : undefined}
              planFolder={canWrite && currentFolder && !selection ? path : undefined}
              portal={portal}
              layout={layout}
              setLayout={setLayout}
              sort={sort}
              setSort={setSort}
              hidden={hidden}
              setHidden={setHidden}
            />
          </ActionGroup>
        </header>
      }
      bodyFooter={
        <>
          {selection && (
            <FileSelectionBar
              inbox={inbox}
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
                // Dialog close autofocus runs later. Keep a newer navigation or inbox focus.
                if (locationRef.current?.matches(':focus')) return
                if (!visible.length || selectionDisabled) searchInput.current?.focus()
                else selectionToggle.current?.focus()
              }}
            />
          )}
          <FolderFooter
            total={total}
            search={search}
            unavailable={checkingFavorite || entries.isPending || entries.isError}
            capacity={capacity}
            offset={offset}
            busy={entries.isFetching}
            onChange={(next) => {
              setOffset(next)
              setSelection(null)
            }}
          />
        </>
      }
    >
      {inbox && (
        <SessionInbox
          path={inbox}
          current={inbox === path}
          filtered={!!search || !!draft || !!offset}
          review={() => {
            if (inbox !== path) navigateFromEntry(inbox)
            else {
              resetFolderView()
              locationRef.current?.focus()
              if (!search && !offset) void entries.refetch()
            }
          }}
          clear={() => {
            setInbox('')
            locationRef.current?.focus()
          }}
        />
      )}
      {(entries.isPlaceholderData || (entries.isError && visible.length > 0)) && (
        <p role="status" className="py-2 text-body-small text-on-surface-variant">
          Showing last known entries; the current folder contents are not confirmed.
        </p>
      )}
      {!checkingFavorite && !writable && root.data && (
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
      {entries.data && !checkingFavorite && !entries.isError && visible.length === 0 && (
        <div className="py-12">
          <FolderEmptyState
            offset={offset}
            search={search}
            storageState={storageState}
            onRetry={() => void root.refetch()}
            onClearSearch={() => clearSearch(entries.refetch)}
          />
        </div>
      )}
    </FileList>
  )
}

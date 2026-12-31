import { AppLayout } from '@usecloud/ui'
import { type ReactNode, type RefObject, useLayoutEffect, useState } from 'react'

import type { FileEntry } from '@/entities/file-entry'
import { folderArchive, useFolderDownload } from '@/features/download-selection'
import {
  BrowseFolder,
  FileDetailsDialog,
  FileIntegrity,
  FolderCompare,
  TreeSearch,
  useFolderMatches,
  useFolderUsage,
} from '@/features/entry-actions'

import { FileDetailsPanel } from './FileDetailsPanel'
import { FileListEntries } from './FileListEntries'
import { useWideFileList } from './use-wide-file-list'

type DetailSelection = {
  path: string
  context: string
  entry: FileEntry
  returnFocus: () => void
  focusRequest: number
}

export function FileList({
  entries,
  navigate,
  writable,
  portal,
  layout = 'list',
  selection,
  sort = 'name',
  context,
  hidden = false,
  usageAvailable = false,
  stale = false,
  fallback,
  workspace,
  busy,
  startSidebar,
  areas,
  compactFavorites,
  bodyHeader,
  bodyFooter,
  children,
}: {
  entries: FileEntry[]
  navigate: (path: string) => void
  writable: boolean
  portal: HTMLElement
  layout?: 'list' | 'grid'
  selection?: { paths: ReadonlySet<string>; onToggle: (path: string) => void; disabled: boolean }
  sort?: string
  context: string
  hidden?: boolean
  usageAvailable?: boolean
  stale?: boolean
  fallback: RefObject<HTMLButtonElement | null>
  busy?: boolean
  workspace?: RefObject<HTMLDivElement | null>
  areas?: ReactNode
  compactFavorites?: ReactNode
  startSidebar?: ReactNode
  bodyHeader?: ReactNode
  bodyFooter?: ReactNode
  children?: ReactNode
}) {
  const [selected, setSelected] = useState<{ path: string; context: string } | null>(null)
  const [details, setDetails] = useState<DetailSelection | null>(null)
  const { area, rem, wide, showSidebar } = useWideFileList(workspace)
  const currentEntry = details && entries.find((entry) => entry.path === details.path)
  const invalid = !!details && (details.context !== context || !currentEntry)
  // Retain the mounted panel until layout cleanup can inspect its actual focus.
  // The invalid entry is removed before paint, not presented in a new context.
  const detailEntry = currentEntry || details?.entry
  useLayoutEffect(() => {
    if (
      selected &&
      (selected.context !== context || !entries.some((entry) => entry.path === selected.path))
    ) {
      setSelected(null)
    }
    if (!invalid) return
    const root = portal.getRootNode() as Document | ShadowRoot
    const active = root.activeElement
    const focusedDetails =
      active?.closest('[data-entry-details]') ||
      (active?.matches('[role="region"]') && active.querySelector('[data-entry-details]'))
    setDetails(null)
    if (focusedDetails) {
      // A compact modal releases its focus scope on close. Only restore if
      // there is still no other focused control after that cleanup.
      requestAnimationFrame(() => {
        const next = root.activeElement
        if (!next || next === active || next === portal.ownerDocument.body) {
          fallback.current?.focus()
        }
      })
    }
  }, [context, entries, fallback, invalid, portal, selected])
  function entrySelected(path: string) {
    return selection
      ? selection.paths.has(path)
      : selected?.context === context && selected.path === path
  }
  function openEntry(entry: FileEntry, button: HTMLButtonElement) {
    if (selection) {
      selection.onToggle(entry.path)
      return
    }
    setSelected({ path: entry.path, context })
    if (entry.kind === 'directory') browseFolder(entry.path)
    else if (wide && details) {
      setDetails({
        ...details,
        path: entry.path,
        entry,
        context,
        returnFocus: () => button.focus(),
      })
    }
  }
  function openDetails(entry: FileEntry, returnFocus: () => void) {
    setSelected({ path: entry.path, context })
    setDetails((previous) => ({
      path: entry.path,
      context,
      entry,
      returnFocus,
      focusRequest: (previous?.focusRequest ?? 0) + 1,
    }))
  }
  const folderPath =
    usageAvailable && !invalid && !stale && currentEntry?.kind === 'directory'
      ? currentEntry.path
      : undefined
  const folderSelection = JSON.stringify([context, currentEntry?.modifiedAt, details?.focusRequest])
  function browseFolder(path: string) {
    setDetails(null)
    navigate(path)
  }
  const duplicates = useFolderMatches(folderPath, hidden, folderSelection)
  const toolsKey = JSON.stringify([folderSelection, folderPath, hidden])
  const insights =
    usageAvailable && !invalid && !stale && currentEntry?.kind === 'file' ? (
      <FileIntegrity
        key={JSON.stringify([folderSelection, currentEntry.path, currentEntry.size, hidden])}
        entry={currentEntry}
        hidden={hidden}
      />
    ) : duplicates && currentEntry ? (
      <BrowseFolder.Provider key={toolsKey} value={browseFolder}>
        <TreeSearch root={currentEntry.path} />
        {duplicates}
        <FolderCompare entry={currentEntry} hidden={hidden} />
      </BrowseFolder.Provider>
    ) : null
  const usageControl = useFolderUsage({
    path: folderPath,
    selection: folderSelection,
    hidden,
    navigate: browseFolder,
  })
  const download = useFolderDownload(
    portal,
    folderPath ? { path: folderPath, adapter: folderArchive } : undefined,
    JSON.stringify([context, currentEntry?.modifiedAt, details?.focusRequest, hidden]),
  )
  const usage = download.action ? (
    <>
      {usageControl}
      {download.action}
    </>
  ) : (
    usageControl
  )
  function closePanel() {
    const restore = details?.returnFocus
    setDetails(null)
    restore?.()
  }
  return (
    <div ref={area} className="files-workspace relative h-full min-h-0 min-w-0">
      <span
        ref={rem}
        className="pointer-events-none invisible absolute h-0 w-[1rem]"
        aria-hidden="true"
      />
      <AppLayout
        className="files-layout"
        profile="document-browser"
        aria-busy={busy}
        bodyLabel="Files content"
        startSidebarLabel="Storage navigation"
        endSidebarLabel="File metadata"
        startSidebar={showSidebar ? startSidebar : undefined}
        bodyHeader={
          !showSidebar && areas ? (
            <>
              {areas}
              {bodyHeader}
            </>
          ) : (
            bodyHeader
          )
        }
        bodyFooter={bodyFooter}
        endSidebar={
          wide && details && detailEntry ? (
            <FileDetailsPanel
              portal={portal}
              matches={insights}
              usage={usage}
              entry={detailEntry}
              stale={stale}
              focusRequest={details.focusRequest}
              close={closePanel}
            />
          ) : undefined
        }
      >
        {!showSidebar && compactFavorites}
        {children}
        {entries.length > 0 && (
          <FileListEntries
            entries={entries}
            navigate={navigate}
            writable={writable}
            portal={portal}
            layout={layout}
            selectionDisabled={selection?.disabled}
            sort={sort}
            entrySelected={entrySelected}
            openEntry={openEntry}
            onDetails={openDetails}
          />
        )}
      </AppLayout>
      {download.dialog}
      {!download.dialog && details && detailEntry && !wide && (
        <FileDetailsDialog
          matches={insights}
          usage={usage}
          entry={detailEntry}
          stale={stale}
          open
          onClose={() => setDetails(null)}
          portal={portal}
          returnFocus={details.returnFocus}
        />
      )}
    </div>
  )
}

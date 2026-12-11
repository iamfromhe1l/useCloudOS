import { useState } from 'react'

import type { FileEntry } from '@/entities/file-entry'
import { FileDetailsDialog } from '@/features/entry-actions'

import { FileDetailsPanel } from './FileDetailsPanel'
import { FileListEntries } from './FileListEntries'
import { useWideFileList } from './use-wide-file-list'

type DetailSelection = {
  path: string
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
}: {
  entries: FileEntry[]
  navigate: (path: string) => void
  writable: boolean
  portal: HTMLElement
  layout?: 'list' | 'grid'
  selection?: { paths: ReadonlySet<string>; onToggle: (path: string) => void; disabled: boolean }
  sort?: string
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const [details, setDetails] = useState<DetailSelection | null>(null)
  const { area, rem, wide } = useWideFileList()
  const detailEntry = details && entries.find((entry) => entry.path === details.path)
  // A filtered/removed entry must not silently re-open when it reappears.
  if (details && !detailEntry) setDetails(null)
  function entrySelected(path: string) {
    return selection ? selection.paths.has(path) : selected === path
  }
  function openEntry(entry: FileEntry, button: HTMLButtonElement) {
    if (selection) {
      selection.onToggle(entry.path)
      return
    }
    setSelected(entry.path)
    if (entry.kind === 'directory') {
      setDetails(null)
      navigate(entry.path)
    } else if (wide && details) {
      setDetails({ ...details, path: entry.path, returnFocus: () => button.focus() })
    }
  }
  function openDetails(entry: FileEntry, returnFocus: () => void) {
    setSelected(entry.path)
    setDetails((previous) => ({
      path: entry.path,
      returnFocus,
      focusRequest: (previous?.focusRequest ?? 0) + 1,
    }))
  }
  function closePanel() {
    const restore = details?.returnFocus
    setDetails(null)
    restore?.()
  }
  return (
    <div
      ref={area}
      className="files-list-workspace relative min-w-0"
      data-details={wide && !!detailEntry}
    >
      <span
        ref={rem}
        className="pointer-events-none invisible absolute h-0 w-[1rem]"
        aria-hidden="true"
      />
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
      {details &&
        detailEntry &&
        (wide ? (
          <FileDetailsPanel
            entry={detailEntry}
            focusRequest={details.focusRequest}
            close={closePanel}
          />
        ) : (
          <FileDetailsDialog
            entry={detailEntry}
            open
            onClose={() => setDetails(null)}
            portal={portal}
            returnFocus={details.returnFocus}
          />
        ))}
    </div>
  )
}

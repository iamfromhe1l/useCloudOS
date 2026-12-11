import { type RefObject, useLayoutEffect, useState } from 'react'

import type { FileEntry } from '@/entities/file-entry'
import { FileDetailsDialog } from '@/features/entry-actions'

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
  stale = false,
  fallback,
}: {
  entries: FileEntry[]
  navigate: (path: string) => void
  writable: boolean
  portal: HTMLElement
  layout?: 'list' | 'grid'
  selection?: { paths: ReadonlySet<string>; onToggle: (path: string) => void; disabled: boolean }
  sort?: string
  context: string
  stale?: boolean
  fallback: RefObject<HTMLButtonElement | null>
}) {
  const [selected, setSelected] = useState<{ path: string; context: string } | null>(null)
  const [details, setDetails] = useState<DetailSelection | null>(null)
  const { area, rem, wide } = useWideFileList()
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
    const focusedDetails = active?.closest('[data-entry-details]')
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
    if (entry.kind === 'directory') {
      setDetails(null)
      navigate(entry.path)
    } else if (wide && details) {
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
      {details &&
        detailEntry &&
        (wide ? (
          <FileDetailsPanel
            entry={detailEntry}
            stale={stale}
            focusRequest={details.focusRequest}
            close={closePanel}
          />
        ) : (
          <FileDetailsDialog
            entry={detailEntry}
            stale={stale}
            open
            onClose={() => setDetails(null)}
            portal={portal}
            returnFocus={details.returnFocus}
          />
        ))}
    </div>
  )
}

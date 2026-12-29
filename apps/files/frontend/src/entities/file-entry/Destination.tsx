import { PillButton } from '@usecloud/ui'
import { useRef, useState } from 'react'

import { allowed, parent } from './destination-path'
import { type FileEntry, useEntries } from './queries'

export function Destination({
  action = 'move',
  comparison,
  inbox,
  items,
  review,
}: {
  action?: 'copy' | 'move'
  comparison?: {
    hidden: boolean
    safe: (path: string) => boolean
    separate: (path: string) => boolean
  }
  inbox?: string
  items: readonly FileEntry[]
  review: (folder: string) => void
}) {
  const [folder, setFolder] = useState(parent(items[0]?.path ?? ''))
  const [offset, setOffset] = useState(0)
  const location = useRef<HTMLParagraphElement>(null)
  const page = useEntries(folder, 'name', comparison?.hidden ?? false, offset, '', true)
  const ready =
    page.isSuccess &&
    page.isFetchedAfterMount &&
    !page.isPlaceholderData &&
    page.fetchStatus === 'idle'
  const folders = ready
    ? page.data.entries.filter(
        (entry) =>
          entry.kind === 'directory' &&
          (!comparison ||
            (comparison.safe(entry.path) &&
              entry.path === (folder ? folder + '/' : '') + entry.name &&
              !entry.name.includes('/'))) &&
          !items.some((item) => item.path === entry.path),
      )
    : []
  function navigate(next: string, start = 0) {
    setFolder(next)
    setOffset(start)
    location.current?.focus()
  }
  return (
    <>
      <p ref={location} tabIndex={-1} className="text-title-medium wrap-anywhere">
        Shared storage / {comparison ? <bdi className="whitespace-pre-wrap">{folder}</bdi> : folder}
      </p>
      <div className="flex flex-wrap gap-2">
        {inbox && folder !== inbox && allowed(items, inbox) && (
          <PillButton
            tone="neutral"
            className="max-w-full wrap-anywhere whitespace-normal"
            onClick={() => navigate(inbox)}
          >
            Choose session inbox: {inbox}
          </PillButton>
        )}
        {folder && (
          <PillButton tone="quiet" onClick={() => navigate(parent(folder))}>
            Up one folder
          </PillButton>
        )}
        {offset > 0 && (
          <PillButton tone="quiet" onClick={() => navigate(folder, offset - 100)}>
            Previous page
          </PillButton>
        )}
        {ready && offset + 100 < page.data.total && (
          <PillButton tone="quiet" onClick={() => navigate(folder, offset + 100)}>
            Next page
          </PillButton>
        )}
      </div>
      {page.isError || page.isPaused ? (
        <div role="alert">
          Cannot check this folder.{' '}
          <PillButton onClick={() => void page.refetch()}>Retry</PillButton>
        </div>
      ) : !ready ? (
        <p role="status">Checking folder…</p>
      ) : folders.length ? (
        <ul
          aria-label={comparison ? 'Shared folders' : 'Destination folders'}
          className="divide-y divide-outline-variant"
        >
          {folders.map((entry) => (
            <li key={entry.path}>
              <PillButton
                tone="quiet"
                className="max-w-full wrap-anywhere whitespace-normal"
                onClick={() => navigate(entry.path)}
              >
                {comparison ? <bdi className="whitespace-pre-wrap">{entry.name}</bdi> : entry.name}
              </PillButton>
            </li>
          ))}
        </ul>
      ) : (
        <p>No other folders on this page.</p>
      )}
      <PillButton
        disabled={!ready || !(comparison ? comparison.separate(folder) : allowed(items, folder))}
        onClick={() => review(folder)}
      >
        {comparison ? 'Use this folder' : 'Review ' + action + ' here'}
      </PillButton>
    </>
  )
}

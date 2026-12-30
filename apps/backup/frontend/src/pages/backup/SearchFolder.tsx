import { Button } from '@usecloud/ui'
import { useLayoutEffect, useRef } from 'react'

import type { PageIdentity } from './comparePage'
import type { Match } from './searchReport'
import { FolderDownload } from './SnapshotFolder'
import { canExportFolder } from './subtree'

type Props = {
  identity: PageIdentity
  rows: Match[]
  time: string
  busy: boolean
  back: () => void
  invalidate: (message: string, focused: boolean) => void
}

export function SearchFolder({ identity, rows, time, busy, back, invalidate }: Props) {
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    heading.current?.focus()
  }, [])
  // Complete literal path search includes every descendant of a matching
  // directory. Stay on that revision instead of issuing an unpinned browse.
  const prefix = identity.folder + '/'
  const contents = rows.filter((row) => row.path.startsWith(prefix))
  const encoder = new TextEncoder()
  const pathBytes =
    [identity.folder, ...contents.map((row) => row.path)].reduce(
      (sum, path) => sum + encoder.encode(path).length,
      0,
    ) +
    1 +
    contents.filter((row) => row.kind === 'directory').length
  const bytes = contents.reduce((sum, row) => sum + row.size, 0)
  const supported =
    canExportFolder(identity) && contents.every((row) => row.path.normalize() === row.path)
  return (
    <section aria-label="Folder contents" className="grid min-w-0 gap-2 text-body-small">
      <h4 ref={heading} tabIndex={-1} className="text-title-medium font-semibold">
        <bdi className="whitespace-pre-wrap">{identity.folder}</bdi>
      </h4>
      <p>
        <time dateTime={time}>{new Date(time).toLocaleString()}</time> ·{' '}
        <bdi>{identity.snapshot}</bdi>
      </p>
      <Button
        tone="quiet"
        className="w-fit max-w-full whitespace-normal @max-[12rem]:px-1"
        onClick={back}
      >
        Back to results
      </Button>
      {!supported ? (
        <p>TAR unavailable for this path.</p>
      ) : pathBytes > 64 * 1024 ? (
        <p>Folder exceeds the 64 KiB path limit.</p>
      ) : bytes > 8 * 1024 * 1024 ? (
        <p>Folder exceeds the 8 MiB file limit.</p>
      ) : (
        !busy && (
          <FolderDownload
            identity={identity}
            label="Download folder TAR"
            onInvalid={(message) =>
              invalidate(message, !!heading.current?.parentElement?.matches(':focus-within'))
            }
          />
        )
      )}
      {contents.length ? (
        <ul aria-label="Files and subfolders" className="grid min-w-0 gap-1">
          {contents.map((row) => (
            <li
              key={row.path}
              className="flex min-w-0 flex-wrap justify-between gap-1 rounded-shape-row bg-surface p-2"
            >
              <bdi className="whitespace-pre-wrap">{row.path.slice(prefix.length)}</bdi>
              <span>{row.kind === 'directory' ? 'Folder' : row.size.toLocaleString() + ' B'}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p>This folder is empty.</p>
      )}
    </section>
  )
}

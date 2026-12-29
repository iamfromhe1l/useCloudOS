import { Button, Skeleton } from '@usecloud/ui'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { RestoreCopy } from '@/features/restore-copy'
import { planRoute, request } from '@/shared/api'

import { validSnapshotPage } from './comparePage'
import {
  type BrowserProps,
  type PickedFile,
  SnapshotEntries,
  type SnapshotEntry,
} from './SnapshotEntries'
import { SnapshotFolder } from './SnapshotFolder'
type SnapshotPage = { entries: SnapshotEntry[]; next?: string }

export function SnapshotBrowser({ planId, snapshot, copy, compare }: BrowserProps) {
  const [picked, setPicked] = useState<PickedFile>()
  const returnTo = useRef<HTMLButtonElement | null>(null)
  useLayoutEffect(() => {
    if (!picked && returnTo.current) {
      returnTo.current.focus()
      returnTo.current = null
    }
  }, [picked])
  const heading = useRef<HTMLHeadingElement>(null)
  const [files, setFiles] = useState(new Map<string, number>())
  const [selectionError, setSelectionError] = useState('')
  const [folder, setFolder] = useState('')
  const [cursors, setCursors] = useState([''])
  const [version, setVersion] = useState(0)
  const [page, setPage] = useState<SnapshotPage>()
  const [error, setError] = useState('')
  const after = cursors.at(-1) ?? ''
  const identity = compare && { plan: planId, snapshot, folder, after, ...compare }

  useEffect(() => {
    const controller = new AbortController()
    const route = planRoute('restore', planId, { snapshot, browse: '1', folder, after })
    void request<SnapshotPage>(route, undefined, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setPage(result)
      },
      (failure: Error) => {
        if (!controller.signal.aborted) setError(failure.message)
      },
    )
    return () => controller.abort()
  }, [after, folder, planId, snapshot, version])

  function resetPage() {
    setPage(undefined)
    setError('')
  }

  function navigate(path: string) {
    if (path === folder && !after) return
    resetPage()
    setFolder(path)
    setCursors([''])
  }

  function selectionQuery(paths: Map<string, number>) {
    const query = new URLSearchParams({ snapshot, plan: planId, file: '.' })
    for (const path of paths.keys()) query.append('pick', path)
    return query.toString()
  }

  function toggle(path: string, size: number) {
    const next = new Map(files)
    if (next.has(path)) next.delete(path)
    else {
      if (
        next.size >= 32 ||
        !Number.isSafeInteger(size) ||
        size < 0 ||
        size + total > 8 * 1024 * 1024
      ) {
        setSelectionError(
          'Select up to 32 files and 8 MiB in total. Larger files can be downloaded individually.',
        )
        return
      }
      next.set(path, size)
      if (selectionQuery(next).length > 8192) {
        setSelectionError('The selected paths are too long. Choose fewer files.')
        return
      }
      // Match Go strings.EqualFold: Unicode simple folding, no locale,
      // normalization or multi-character expansions. Treat names as literals.
      const literal = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const equivalent = new RegExp('^' + literal + '$', 'iu')
      if (/\p{Cc}/u.test(path) || Array.from(files.keys()).some((name) => equivalent.test(name))) {
        setSelectionError(
          'Download files with conflicting names or control characters individually.',
        )
        return
      }
    }
    setSelectionError('')
    setFiles(next)
  }
  const total = Array.from(files.values()).reduce((sum, size) => sum + size, 0)
  const canDownload = page && identity && !picked && validSnapshotPage({ ...page, identity })
  const segments = folder ? folder.split('/') : []
  return (
    <section className="grid min-w-0 gap-3" aria-label="Snapshot contents">
      <h3 ref={heading} tabIndex={-1} className="text-title-large font-semibold">
        Snapshot contents
      </h3>
      {picked && copy && (
        <RestoreCopy
          point={{
            plan: planId,
            snapshot,
            source: picked.source,
            file: {
              size: picked.size,
              entry: picked.path,
              revision: copy.revision,
              directory: copy.source,
            },
          }}
          name={copy.name}
          time={copy.time}
          blocked={!page || !!error}
          onClose={() => setPicked(undefined)}
        />
      )}
      <div hidden={!!picked && !!copy}>
        <div className="grid min-w-0 gap-3">
          <p className="text-body-small text-on-surface-variant">
            Select up to 32 files (8 MiB total) across folders for one TAR download.
          </p>
          {selectionError && (
            <p role="alert" className="text-error">
              {selectionError}
            </p>
          )}
          {files.size > 0 && (
            <div className="grid min-w-0 gap-2">
              <details>
                <summary className="cursor-pointer py-2">
                  Selected: {files.size} · {total.toLocaleString()} bytes
                </summary>
                <ul>
                  {Array.from(files, ([path, size]) => (
                    <li key={path} className="flex flex-wrap items-center justify-between gap-2">
                      <span className="min-w-0 grow basis-20 break-all">{path}</span>
                      <Button
                        aria-label={`Remove ${path}`}
                        onClick={() => {
                          toggle(path, size)
                          heading.current?.focus()
                        }}
                      >
                        Remove
                      </Button>
                    </li>
                  ))}
                </ul>
              </details>
              <div className="flex flex-wrap items-center gap-3">
                <a
                  className="inline-flex min-h-11 items-center text-primary underline"
                  href={'/api/apps/backup/restore?' + selectionQuery(files)}
                >
                  Download selected files
                </a>
                <Button
                  onClick={() => {
                    heading.current?.focus()
                    setFiles(new Map())
                    setSelectionError('')
                  }}
                >
                  Clear selection
                </Button>
              </div>
            </div>
          )}
          {segments.length > 0 && (
            <SnapshotFolder
              folder={folder}
              up={() => navigate(segments.slice(0, -1).join('/'))}
              busy={!page && !error}
              identity={canDownload ? identity : undefined}
            />
          )}
          {error && (
            <div className="grid gap-2">
              <p role="alert" className="text-error">
                {error}
              </p>
              <div>
                <Button
                  onClick={() => {
                    resetPage()
                    setVersion(version + 1)
                  }}
                >
                  Retry
                </Button>
              </div>
            </div>
          )}
          {!page && !error && (
            <div role="status" aria-label="Loading snapshot contents">
              <Skeleton className="h-12 w-full" />
            </div>
          )}
          {page && page.entries.length === 0 && <p>This folder is empty.</p>}
          {page && page.entries.length > 0 && (
            <SnapshotEntries
              planId={planId}
              snapshot={snapshot}
              comparison={compare && !picked ? { ...compare, after, next: page.next } : undefined}
              entries={page.entries}
              folder={folder}
              files={files}
              toggle={toggle}
              navigate={navigate}
              copy={copy}
              open={(trigger, file) => {
                returnTo.current = trigger
                setPicked(file)
              }}
            />
          )}
          {page && (cursors.length > 1 || page.next) && (
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={cursors.length === 1}
                onClick={() => {
                  resetPage()
                  setCursors(cursors.slice(0, -1))
                }}
              >
                Previous page
              </Button>
              {page.next && (
                <Button
                  onClick={() => {
                    resetPage()
                    setCursors([...cursors, page.next!])
                  }}
                >
                  Next page
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

import { Button, Icon, Skeleton } from '@usecloud/ui'
import { useEffect, useRef, useState } from 'react'

import { planRoute, request } from '@/shared/api'

type SnapshotEntry = { name: string; directory: boolean; size: number }
type SnapshotPage = { entries: SnapshotEntry[]; next?: string }

export function SnapshotBrowser({ planId, snapshot }: { planId: string; snapshot: string }) {
  const heading = useRef<HTMLHeadingElement>(null)
  const [files, setFiles] = useState(new Map<string, number>())
  const [selectionError, setSelectionError] = useState('')
  const [folder, setFolder] = useState('')
  const [cursors, setCursors] = useState([''])
  const [version, setVersion] = useState(0)
  const [page, setPage] = useState<SnapshotPage>()
  const [error, setError] = useState('')
  const after = cursors.at(-1) ?? ''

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
  const segments = folder ? folder.split('/') : []
  return (
    <section className="grid min-w-0 gap-3" aria-label="Snapshot contents">
      <h3 ref={heading} tabIndex={-1} className="text-base font-medium">
        Snapshot contents
      </h3>
      <p className="text-sm text-on-surface-variant">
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
        <nav aria-label="Snapshot path" className="flex items-center gap-2">
          <Button
            onClick={() => navigate(segments.slice(0, -1).join('/'))}
            disabled={!page && !error}
          >
            Up one folder
          </Button>
          <span aria-current="location" className="min-w-0 break-all" title={folder}>
            {folder}
          </span>
        </nav>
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
        <ul className="divide-y divide-outline-variant">
          {page.entries.map((entry) => {
            const fullPath = folder ? folder + '/' + entry.name : entry.name
            return (
              <li key={entry.name} className="flex min-h-12 flex-wrap items-center gap-3 py-1.5">
                {entry.directory && <Icon name="folder" className="size-5 shrink-0" />}
                {entry.directory ? (
                  <button
                    type="button"
                    className="min-w-0 grow rounded-shape-row py-2 text-left break-all hover:text-primary"
                    onClick={() => navigate(fullPath)}
                  >
                    {entry.name}
                  </button>
                ) : (
                  <>
                    <label className="flex min-h-11 min-w-0 grow basis-24 cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        className="size-5 shrink-0 accent-primary"
                        checked={files.has(fullPath)}
                        onChange={() => toggle(fullPath, entry.size)}
                      />
                      <span className="min-w-0 break-all">{entry.name}</span>
                    </label>
                    <a
                      className="inline-flex min-h-11 shrink-0 items-center rounded-shape-row px-2 text-primary underline"
                      aria-label={`Download ${entry.name}`}
                      href={
                        '/api/apps/backup/' +
                        planRoute('restore', planId, { snapshot, file: fullPath })
                      }
                    >
                      Download
                    </a>
                  </>
                )}
              </li>
            )
          })}
        </ul>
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
    </section>
  )
}

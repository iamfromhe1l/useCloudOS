import { Button, Icon, Skeleton } from '@usecloud/ui'
import { useEffect, useState } from 'react'

import { planRoute, request } from '@/shared/api'

type SnapshotEntry = { name: string; directory: boolean; size: number }
type SnapshotPage = { entries: SnapshotEntry[]; next?: string }

export function SnapshotBrowser({ planId, snapshot }: { planId: string; snapshot: string }) {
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

  const segments = folder ? folder.split('/') : []
  return (
    <section className="grid min-w-0 gap-3" aria-label="Snapshot contents">
      <h3 className="text-base font-medium">Snapshot contents</h3>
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
              <li key={entry.name} className="flex min-h-12 items-center gap-3 py-1.5">
                {entry.directory && <Icon name="folder" className="size-5 shrink-0" />}
                {entry.directory ? (
                  <button
                    type="button"
                    className="min-w-0 grow rounded-shape-small py-2 text-left break-all hover:text-primary"
                    onClick={() => navigate(fullPath)}
                  >
                    {entry.name}
                  </button>
                ) : (
                  <>
                    <span className="min-w-0 grow break-all">{entry.name}</span>
                    <a
                      className="inline-flex min-h-11 shrink-0 items-center rounded-shape-small px-2 text-primary underline"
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

import { usePermission } from '@usecloud/app-sdk/react'
import { Button, TextField } from '@usecloud/ui'
import { useLayoutEffect, useRef, useState } from 'react'

import { entryCopyPoint } from '@/features/restore-copy'

import { SearchFolder } from './SearchFolder'
import {
  type Match,
  searchError,
  searchRoute,
  type SearchScope,
  searchSnapshot,
} from './searchReport'
import type { PickedFile } from './SnapshotEntries'

type Props = {
  scope: SearchScope
  time: string
  canCopy: boolean
  busy: boolean
  open: (trigger: HTMLButtonElement, file: PickedFile) => void
}
export function SnapshotSearch(props: Props) {
  const read = usePermission('storage.shared.read')
  const run = usePermission('background.run')
  const [expanded, setExpanded] = useState(false)
  if (!read || !run) return null
  return (
    <div className="grid min-w-0 gap-2 [overflow-wrap:anywhere]">
      <div>
        <Button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          Search snapshot
        </Button>
      </div>
      {expanded && <SearchPanel {...props} />}
    </div>
  )
}
function SearchPanel({ scope, time, canCopy, busy, open }: Props) {
  const [query, setQuery] = useState('')
  const [rows, setRows] = useState<Match[]>()
  const [folder, setFolder] = useState('')
  const [returnPath, setReturnPath] = useState('')
  const trigger = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (!folder) trigger.current?.focus()
  }, [folder])
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const active = useRef<AbortController | undefined>(undefined)
  const valid = !!searchRoute(scope, query)
  useLayoutEffect(() => () => active.current?.abort(), [])
  const field = useRef<HTMLInputElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  function finishPending() {
    // The user may have tabbed outside the form while the request was in flight.
    if (cancel.current?.matches(':focus')) field.current?.focus()
    setPending(false)
  }
  function clear() {
    active.current?.abort()
    active.current = undefined
    setRows(undefined)
    setReturnPath('')
    setFolder('')
    finishPending()
    setError('')
  }
  async function search() {
    if (!valid || active.current) return
    field.current?.focus()
    clear()
    const controller = new AbortController()
    active.current = controller
    setPending(true)
    const timeout = setTimeout(() => {
      if (active.current === controller) {
        clear()
        setError('Search timed out.')
      }
    }, 45000)
    try {
      const result = await searchSnapshot(scope, query, controller.signal)
      if (active.current === controller && !controller.signal.aborted) setRows(result)
    } catch (e) {
      if (!controller.signal.aborted) setError(searchError(e))
    } finally {
      clearTimeout(timeout)
      if (!controller.signal.aborted) {
        active.current = undefined
        finishPending()
      }
    }
  }
  return (
    <section
      aria-label="Snapshot search"
      className="grid min-w-0 gap-2 rounded-shape-medium bg-surface-container p-3 @max-[12rem]:px-1"
    >
      <p className="text-body-small">
        <time dateTime={time}>{new Date(time).toLocaleString()}</time> · <bdi>{scope.snapshot}</bdi>
      </p>
      <p className="text-body-small text-on-surface-variant">Search checks the entire snapshot.</p>
      <form
        className="flex min-w-0 flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void search()
        }}
      >
        <div className="min-w-0 flex-1 basis-48">
          <TextField
            ref={field}
            variant="filled"
            label="Name or path"
            autoComplete="off"
            value={query}
            onChange={(e) => {
              clear()
              setQuery(e.target.value)
            }}
          />
        </div>
        <Button type="submit" tone="primary" disabled={!valid || pending}>
          Search
        </Button>
        {pending && (
          <Button ref={cancel} type="button" onClick={clear}>
            Cancel search
          </Button>
        )}
      </form>
      {query && !valid && (
        <p role="alert">Use a shorter name or path without control characters (1–256 bytes).</p>
      )}
      {error && (
        <p role="alert" className="text-error">
          {error}
        </p>
      )}
      <p role="status" className="text-body-small empty:hidden">
        {pending
          ? 'Searching…'
          : rows?.length === 0
            ? 'No matches in this snapshot.'
            : rows
              ? 'Matches: ' + rows.length
              : ''}
      </p>
      {rows && folder ? (
        <SearchFolder
          key={folder}
          identity={{ ...scope, folder, after: '' }}
          rows={rows}
          time={time}
          busy={busy}
          back={() => {
            setReturnPath(folder)
            setFolder('')
          }}
          invalidate={(message, focused) => {
            clear()
            setError(message)
            if (focused) field.current?.focus()
          }}
        />
      ) : (
        rows &&
        rows.length > 0 && (
          <ul className="grid min-w-0 gap-1" aria-label="Search results">
            {rows.map(({ path, kind, size }) => {
              const point =
                canCopy &&
                kind === 'file' &&
                entryCopyPoint(scope.plan, scope.snapshot, {
                  directory: scope.source,
                  entry: path,
                  size,
                  revision: scope.revision,
                })
              return (
                <li
                  key={path}
                  className="flex min-w-0 flex-wrap items-center gap-2 rounded-shape-control bg-surface p-2 @max-[12rem]:px-1"
                >
                  <div className="grid min-w-0 flex-1 basis-48">
                    <bdi className="whitespace-pre-wrap">{path}</bdi>
                    <span className="text-body-small text-on-surface-variant">
                      {kind === 'directory' ? 'Folder' : 'File · ' + size.toLocaleString() + ' B'}
                    </span>
                  </div>
                  {kind === 'directory' && (
                    <Button
                      ref={returnPath === path ? trigger : undefined}
                      className="max-w-full whitespace-normal @max-[12rem]:px-1"
                      aria-label={'Open folder ' + path}
                      onClick={() => setFolder(path)}
                    >
                      Open folder
                    </Button>
                  )}
                  {point && (
                    <Button
                      disabled={busy}
                      aria-label={'Restore as copy ' + path}
                      onClick={(e) => open(e.currentTarget, point)}
                    >
                      Restore as copy
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        )
      )}
    </section>
  )
}

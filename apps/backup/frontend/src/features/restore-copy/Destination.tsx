import { usePermission } from '@usecloud/app-sdk/react'
import { Button, Icon, TextField } from '@usecloud/ui'
import { useLayoutEffect, useRef, useState } from 'react'

import { confirmBrowser, type Location, type Page, pageSize, readFolders } from './folders'

type View = Location & { owner?: string; page?: Page; failed?: boolean }

export function Destination({
  locked,
  choose,
  browsing,
}: {
  locked: boolean
  choose: (value: string) => void
  browsing: (open: boolean) => void
}) {
  const read = usePermission('storage.shared.read')
  const run = usePermission('background.run')
  const enabled = read && run && !locked
  const [view, show] = useState<View>()
  const [term, search] = useState('')
  const active = useRef<AbortController | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const returning = useRef(false)
  useLayoutEffect(
    () => () => {
      active.current?.abort()
      active.current = null
    },
    [enabled],
  )
  useLayoutEffect(() => {
    if (view && !enabled) {
      show(undefined)
      browsing(false)
      search('')
    }
  }, [view, enabled, browsing])
  useLayoutEffect(() => {
    if (view && !view.page) heading.current?.focus()
    if (!view && returning.current) {
      returning.current = false
      trigger.current?.focus()
    }
  }, [view])
  function close(folder?: string) {
    active.current?.abort()
    active.current = null
    show(undefined)
    browsing(false)
    search('')
    returning.current = true
    if (folder !== undefined) choose(folder || '/')
  }
  async function load(path: string, query = '', offset = 0, select = false) {
    if (!enabled || active.current) return
    const task = new AbortController()
    active.current = task
    const signal = AbortSignal.any([task.signal, AbortSignal.timeout(15000)])
    const next = { path, search: query, offset }
    browsing(true)
    search(query)
    show(next)
    try {
      const owner = await confirmBrowser(signal, view?.owner)
      if (select) {
        if (active.current === task && view?.page && view.path === path) close(path)
        return
      }
      const page = await readFolders(next, signal)
      await confirmBrowser(signal, owner)
      signal.throwIfAborted()
      if (active.current === task) show({ ...next, page, owner })
    } catch {
      if (active.current === task) show({ ...next, failed: true })
    } finally {
      if (active.current === task) active.current = null
    }
  }
  if (!read || !run) return <p>Browsing unavailable. Enter the Shared folder manually.</p>
  if (!view || locked)
    return (
      <Button ref={trigger} disabled={locked} tone="neutral" onClick={() => void load('')}>
        Browse Shared
      </Button>
    )
  const { path, offset, page, failed } = view
  const parts = path ? path.split('/') : []
  const busy = !page && !failed
  const changed = term.trim() !== view.search
  return (
    <section
      aria-label="Choose destination"
      className="grid min-w-0 gap-2 rounded-shape-large bg-surface-container-high p-3 [overflow-wrap:anywhere] text-on-surface @max-[12rem]:px-1 @max-[12rem]:[&_button]:px-1"
      onKeyDownCapture={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          e.preventDefault()
          close()
        }
      }}
    >
      <h4 tabIndex={-1} ref={heading} className="text-title-medium">
        Choose a Shared folder
      </h4>
      <div className="flex flex-wrap gap-2">
        <Button tone="neutral" onClick={() => close()}>
          {busy ? 'Cancel browsing' : 'Back to typing'}
        </Button>
        {page && (
          <Button tone="primary" onClick={() => void load(path, '', 0, true)}>
            {path ? 'Use this folder' : 'Use Shared root'}
          </Button>
        )}
      </div>
      {busy ? (
        <p role="status">Loading folders…</p>
      ) : failed ? (
        <p role="alert">Cannot list this folder. Check access in Files or enter a path manually.</p>
      ) : null}
      {page && (
        <>
          <nav aria-label="Destination path" className="flex min-w-0 flex-wrap items-center gap-1">
            {path ? (
              <Button tone="quiet" onClick={() => void load('')}>
                Shared
              </Button>
            ) : (
              <strong aria-current="location">Shared /</strong>
            )}
            {parts.map((part, i) => (
              <span key={i} className="flex max-w-full min-w-0 items-center gap-1">
                <span>/</span>
                {i === parts.length - 1 ? (
                  <strong aria-current="location" className="min-w-0 whitespace-pre-wrap">
                    <bdi>{part}</bdi>
                  </strong>
                ) : (
                  <Button tone="quiet" onClick={() => void load(parts.slice(0, i + 1).join('/'))}>
                    <bdi className="min-w-0 whitespace-pre-wrap">{part}</bdi>
                  </Button>
                )}
              </span>
            ))}
          </nav>
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1 basis-40">
              <TextField
                type="search"
                label="Name in this folder"
                value={term}
                onChange={(e) => search(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    void load(path, term.trim())
                  }
                }}
              />
            </div>
            <Button tone="neutral" onClick={() => void load(path, term.trim())}>
              {changed ? 'Search' : 'Refresh'}
            </Button>
          </div>
          {!changed && (
            <>
              <p role="status" className="text-body-small text-on-surface-variant">
                {page.folders.length ? 'Folders only' : 'No selectable folders on this page'} ·{' '}
                {page.total
                  ? 'Entries ' +
                    (offset + 1) +
                    '–' +
                    Math.min(offset + pageSize, page.total) +
                    ' of ' +
                    page.total
                  : '0 entries'}
                {page.skipped && ' · Some names unsupported'}
              </p>
              {page.total > pageSize && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    tone="neutral"
                    disabled={!offset}
                    onClick={() => void load(path, view.search, offset - pageSize)}
                  >
                    Previous
                  </Button>
                  <Button
                    tone="neutral"
                    disabled={offset + pageSize >= page.total}
                    onClick={() => void load(path, view.search, offset + pageSize)}
                  >
                    Next
                  </Button>
                </div>
              )}
              {!!page.folders.length && (
                <ul className="grid min-w-0 gap-1 p-1 @min-[12rem]:max-h-64 @min-[12rem]:overflow-y-auto">
                  {page.folders.map((name) => (
                    <li key={name} className="min-w-0">
                      <Button
                        tone="quiet"
                        className="w-full justify-start px-2 text-left"
                        onClick={() => void load(path ? path + '/' + name : name)}
                      >
                        <span aria-hidden="true" className="shrink-0 @max-[12rem]:hidden">
                          <Icon className="size-5" name="folder" />
                        </span>
                        <bdi className="min-w-0 whitespace-pre-wrap">{name}</bdi>
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </>
      )}
    </section>
  )
}

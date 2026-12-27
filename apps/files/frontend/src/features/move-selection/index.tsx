import { useQueryClient } from '@tanstack/react-query'
import type { ApplicationElement } from '@usecloud/app-sdk'
import { useAppContext } from '@usecloud/app-sdk/react'
import { PillButton } from '@usecloud/ui'
import { Dialog } from '@usecloud/ui/overlays'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { type FileEntry, fileKeys } from '@/entities/file-entry'

import { eligible, moveBatch, type Outcome, outcomes, parent } from './batch-move'
import { Destination } from './Destination'

export function MoveSelection({
  selected,
  inbox,
  portal,
  writable,
  disabled,
  onFinish,
}: {
  selected: readonly FileEntry[]
  inbox?: string
  portal: HTMLElement
  writable: boolean
  disabled: boolean
  onFinish: () => void
}) {
  const [items, setItems] = useState<readonly FileEntry[]>([])
  const [folder, setFolder] = useState('')
  const [phase, setPhase] = useState<'choose' | 'review' | 'running' | 'done'>('choose')
  const [results, setResults] = useState<Outcome[]>([])
  const running = useRef<AbortController | null>(null)
  const stop = useRef(false)
  const [stopping, setStopping] = useState(false)
  const cancel = useRef<HTMLButtonElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const client = useQueryClient()
  const valid = writable && !disabled && eligible(selected)
  const unchanged =
    valid &&
    selected.length === items.length &&
    items.every((entry, i) => entry.path === selected[i]?.path && entry.kind === selected[i]?.kind)
  const host = useAppContext()
  useLayoutEffect(() => () => running.current?.abort(), [])
  useLayoutEffect(
    () => () => {
      if (running.current) stop.current = true
    },
    [host.route, host.applicationId],
  )
  useLayoutEffect(() => {
    if (!writable && running.current) stop.current = true
  }, [writable])

  useEffect(() => {
    if (phase !== 'choose') title.current?.focus()
  }, [phase])
  async function confirm() {
    if (!unchanged || running.current || phase !== 'review') return
    const controller = new AbortController()
    running.current = controller
    stop.current = false
    setStopping(false)
    setPhase('running')
    setResults(items.map(() => 'pending'))
    // A reconnect may belong to another session. Never resume this batch.
    const connection = new AbortController()
    const interrupt = () => connection.abort()
    window.addEventListener('offline', interrupt)
    window.addEventListener('online', interrupt)
    try {
      if (!navigator.onLine) interrupt()
      await moveBatch(
        items,
        folder,
        controller.signal,
        (index, value) => setResults((old) => old.map((v, i) => (i === index ? value : v))),
        () => {
          // HostContext is assigned before the SDK schedules React's render.
          // Check the live element again after the asynchronous root read.
          const tree = portal.getRootNode()
          if (stop.current || !portal.isConnected || !(tree instanceof ShadowRoot)) return true
          const current = (tree.host as ApplicationElement).host
          return (
            current.applicationId !== host.applicationId ||
            current.route !== host.route ||
            !current.permissions.includes('storage.shared.read') ||
            !current.permissions.includes('storage.shared.write')
          )
        },
        connection.signal,
      )
    } finally {
      window.removeEventListener('offline', interrupt)
      window.removeEventListener('online', interrupt)
    }
    if (controller.signal.aborted) return
    running.current = null
    setPhase('done')
    void client.invalidateQueries({
      queryKey: fileKeys.all,
      refetchType: connection.signal.aborted ? 'none' : 'active',
    })
  }
  if (!writable && !items.length) return null
  return (
    <Dialog.Root
      open={!!items.length}
      onOpenChange={(open) => {
        if (phase === 'running') return
        if (open && valid) {
          setItems(selected)
          setPhase('choose')
          setResults([])
        }
        if (!open) setItems([])
      }}
    >
      <Dialog.Trigger asChild>
        <PillButton tone="quiet" disabled={!valid}>
          Move to…
        </PillButton>
      </Dialog.Trigger>
      <Dialog.Portal container={portal}>
        <Dialog.Overlay className="fixed inset-0 z-90 bg-scrim/60" />
        <Dialog.Content
          className="fixed top-1/2 left-1/2 z-100 grid max-h-[85dvh] w-[min(90vw,540px)] -translate-x-1/2 -translate-y-1/2 gap-3 overflow-y-auto rounded-shape-overlay border border-outline-variant bg-surface-container-high p-4 text-on-surface"
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            cancel.current?.focus()
          }}
          onCloseAutoFocus={(e) => {
            if (phase === 'done' || !valid) {
              e.preventDefault()
              onFinish()
            }
          }}
        >
          <Dialog.Title ref={title} tabIndex={-1} className="text-title-large">
            Move selected items
          </Dialog.Title>
          <Dialog.Description className="text-body-medium text-on-surface-variant">
            Within Shared storage only. Existing names are skipped. Each item moves separately.
          </Dialog.Description>
          {items.length > 0 && (
            <p className="wrap-anywhere">From: Shared storage / {parent(items[0]?.path ?? '')}</p>
          )}
          {phase === 'choose' ? (
            items.length > 0 && (
              <Destination
                inbox={inbox}
                items={items}
                review={(path) => {
                  setFolder(path)
                  setPhase('review')
                }}
              />
            )
          ) : (
            <>
              <p className="text-title-medium wrap-anywhere">To: Shared storage / {folder}</p>
              {phase !== 'review' && (
                <p role="status">
                  {results.filter((r) => r === 'moved').length} of {items.length} moved
                  {phase === 'running' ? '…' : ''}
                </p>
              )}
              <ul className="divide-y divide-outline-variant">
                {items.map((entry, i) => (
                  <li key={entry.path} className="py-2 wrap-anywhere">
                    <bdi>{entry.name}</bdi>
                    {results[i] && <p className="text-body-small">{outcomes[results[i]]}</p>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {!unchanged && phase !== 'done' && phase !== 'running' && (
            <p role="alert">Selection or access changed. Close and check the folder.</p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            {phase === 'running' ? (
              <PillButton
                onClick={() => {
                  stop.current = true
                  setStopping(true)
                }}
              >
                {stopping ? 'Stopping…' : 'Stop after current'}
              </PillButton>
            ) : (
              <Dialog.Close asChild>
                <PillButton tone="quiet" ref={cancel}>
                  {phase === 'done' ? 'Close' : 'Cancel'}
                </PillButton>
              </Dialog.Close>
            )}
            {phase === 'review' && (
              <>
                <PillButton
                  tone="quiet"
                  onClick={() => {
                    setPhase('choose')
                    cancel.current?.focus()
                  }}
                >
                  Change folder
                </PillButton>
                <PillButton disabled={!unchanged} onClick={() => void confirm()}>
                  Move {items.length} {items.length === 1 ? 'item' : 'items'}
                </PillButton>
              </>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

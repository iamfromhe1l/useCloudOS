import { useQueryClient } from '@tanstack/react-query'
import type { ApplicationElement } from '@usecloud/app-sdk'
import { useAppContext } from '@usecloud/app-sdk/react'
import { PillButton } from '@usecloud/ui'
import { Dialog } from '@usecloud/ui/overlays'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { Destination, type FileEntry, fileKeys } from '@/entities/file-entry'

import { type CopyResult, type CopyTarget, planCopy, runCopyBatch } from './batch-copy'
import { CopyResults } from './CopyResults'

export function CopySelection({
  portal,
  writable,
  onExit,
  selected,
  visible,
  maxFileBytes,
  disabled,
}: {
  portal: HTMLElement
  writable: boolean
  onExit: () => void
  selected: readonly FileEntry[]
  visible: readonly FileEntry[]
  maxFileBytes: number
  disabled: boolean
}) {
  const plan = planCopy(selected, visible, maxFileBytes)
  const [targets, setTargets] = useState<CopyTarget[]>([])
  const [results, setResults] = useState<CopyResult[]>([])
  const [items, setItems] = useState<readonly FileEntry[]>([])
  const host = useAppContext()
  const valid = writable && !disabled && plan.targets.length > 0
  const unchanged =
    valid &&
    items.length === selected.length &&
    items.every(
      (entry, i) =>
        entry.path === selected[i]?.path &&
        entry.size === selected[i]?.size &&
        entry.modifiedAt === selected[i]?.modifiedAt,
    )
  const [phase, setPhase] = useState<'choose' | 'review' | 'running' | 'done'>('review')
  const [stopping, setStopping] = useState(false)
  const running = useRef<AbortController | null>(null)
  const stop = useRef(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const status = useRef<HTMLParagraphElement>(null)
  const client = useQueryClient()
  const copied = results.filter((result) => result === 'copied').length
  const completed = results.filter((result) => result !== 'pending').length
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
    if (phase === 'running') status.current?.focus()
    if (phase === 'choose' || phase === 'review') title.current?.focus()
    if (phase === 'done') cancel.current?.focus()
  }, [phase])

  function changeOpen(open: boolean) {
    if (phase === 'running') return
    if (open && !valid) return
    setItems(open ? selected : [])
    setTargets(open ? plan.targets : [])
    setResults([])
    setPhase('review')
    setStopping(false)
  }

  async function confirm() {
    if (running.current || phase !== 'review' || !unchanged || tooLong) return
    const controller = new AbortController()
    running.current = controller
    stop.current = false
    setResults(targets.map(() => 'pending'))
    setPhase('running')
    const connection = new AbortController()
    const interrupt = () => connection.abort()
    window.addEventListener('offline', interrupt)
    window.addEventListener('online', interrupt)
    try {
      if (!navigator.onLine) interrupt()
      await runCopyBatch(
        targets,
        controller.signal,
        () => {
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
        (index, result) => {
          setResults((previous) => previous.map((state, i) => (index === i ? result : state)))
        },
        undefined,
        connection.signal,
      )
    } finally {
      window.removeEventListener('online', interrupt)
      window.removeEventListener('offline', interrupt)
    }
    if (controller.signal.aborted) return
    running.current = null
    void client.invalidateQueries({
      queryKey: fileKeys.all,
      refetchType: connection.signal.aborted ? 'none' : 'active',
    })
    setPhase('done')
  }

  if (!writable && !targets.length) return null
  const elsewhere = targets[0]?.folder !== undefined
  const tooLong = targets.some(
    (t) =>
      t.folder !== undefined &&
      new TextEncoder().encode(t.folder ? t.folder + '/' + t.name : t.name).length > 4096,
  )
  return (
    <Dialog.Root open={targets.length > 0} onOpenChange={changeOpen}>
      <Dialog.Trigger asChild>
        <PillButton tone="quiet" ref={trigger} disabled={!valid} title={plan.reason || undefined}>
          Duplicate files
        </PillButton>
      </Dialog.Trigger>
      {plan.reason && !disabled && (
        <p className="text-body-small text-on-surface-variant sm:basis-full">{plan.reason}</p>
      )}
      <Dialog.Portal container={portal}>
        <Dialog.Overlay className="fixed inset-0 z-90 bg-scrim/60" />
        <Dialog.Content
          className="fixed top-1/2 left-1/2 z-100 flex max-h-[85dvh] w-[min(90vw,540px)] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 overflow-y-auto rounded-shape-overlay border border-outline-variant bg-surface-container-high p-4 text-on-surface"
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            cancel.current?.focus()
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            if (!valid) onExit()
            else trigger.current?.focus()
          }}
        >
          <Dialog.Title ref={title} tabIndex={-1} className="text-title-large">
            Duplicate files
          </Dialog.Title>
          <Dialog.Description className="text-body-medium text-on-surface-variant">
            Originals stay in place. Existing names are skipped. Shared storage only.
          </Dialog.Description>
          {phase === 'choose' ? (
            <Destination
              action="copy"
              items={items}
              review={(folder) => {
                setTargets(
                  items.map((item) => ({
                    source: item.path,
                    name: item.name,
                    label: item.name,
                    folder,
                  })),
                )
                setPhase('review')
              }}
            />
          ) : (
            <>
              {phase === 'review' && (
                <div className="flex flex-wrap gap-2">
                  <PillButton
                    tone="neutral"
                    disabled={!unchanged}
                    onClick={() => setPhase('choose')}
                  >
                    {elsewhere ? 'Change folder' : 'Copy to another folder…'}
                  </PillButton>
                  {elsewhere && (
                    <PillButton
                      tone="quiet"
                      disabled={!unchanged}
                      onClick={() => {
                        setTargets(plan.targets)
                        title.current?.focus()
                      }}
                    >
                      Use current folder
                    </PillButton>
                  )}
                </div>
              )}
              {tooLong && <p role="alert">Destination path too long. Choose a shorter path.</p>}
              {phase === 'review' && !unchanged && (
                <p role="alert">Selection or access changed. Cancel and review again.</p>
              )}
              {phase !== 'review' && (
                /* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Keeps progress in the keyboard focus order when the submit button is replaced. */
                <p ref={status} role="status" tabIndex={0} className="text-body-medium">
                  {phase === 'running'
                    ? stopping
                      ? 'Stopping after the current file…'
                      : completed + ' of ' + targets.length + ' processed'
                    : copied + ' of ' + targets.length + ' copied'}
                </p>
              )}
              <CopyResults targets={targets} results={results} />
            </>
          )}
          {phase === 'running' ? (
            <div className="flex justify-end">
              <PillButton
                tone="quiet"
                disabled={stopping}
                onClick={() => {
                  stop.current = true
                  setStopping(true)
                }}
              >
                Stop after current
              </PillButton>
            </div>
          ) : (
            <div className="flex flex-wrap justify-end gap-2">
              <Dialog.Close asChild>
                <PillButton ref={cancel} type="button" tone="quiet">
                  {phase === 'done' ? 'Close' : 'Cancel'}
                </PillButton>
              </Dialog.Close>
              {phase === 'review' && (
                <PillButton disabled={!unchanged || tooLong} onClick={() => void confirm()}>
                  Create {targets.length} {targets.length === 1 ? 'copy' : 'copies'}
                </PillButton>
              )}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

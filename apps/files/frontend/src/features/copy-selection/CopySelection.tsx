import { useQueryClient } from '@tanstack/react-query'
import { PillButton } from '@usecloud/ui'
import { Dialog } from '@usecloud/ui/overlays'
import { useEffect, useRef, useState } from 'react'

import { type FileEntry, fileKeys } from '@/entities/file-entry'

import { type CopyResult, type CopyTarget, planCopy, runCopyBatch } from './batch-copy'

const outcome: Record<CopyResult, string> = {
  pending: 'Not started',
  copied: 'Copied',
  conflict: 'Skipped: name already exists',
  unavailable: 'Skipped: source no longer available',
  rejected: 'Not copied: request rejected',
  unconfirmed: 'Outcome unknown: check the folder before trying again',
}

export function CopySelection({
  portal,
  selected,
  visible,
  maxFileBytes,
  disabled,
}: {
  portal: HTMLElement
  selected: readonly FileEntry[]
  visible: readonly FileEntry[]
  maxFileBytes: number
  disabled: boolean
}) {
  const plan = planCopy(selected, visible, maxFileBytes)
  const [targets, setTargets] = useState<CopyTarget[]>([])
  const [results, setResults] = useState<CopyResult[]>([])
  const [phase, setPhase] = useState<'review' | 'running' | 'done'>('review')
  const [stopping, setStopping] = useState(false)
  const running = useRef<AbortController | null>(null)
  const stop = useRef(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const status = useRef<HTMLParagraphElement>(null)
  const client = useQueryClient()
  const copied = results.filter((result) => result === 'copied').length
  const completed = results.filter((result) => result !== 'pending').length
  useEffect(() => () => running.current?.abort(), [])
  useEffect(() => {
    if (phase === 'running') status.current?.focus()
    if (phase === 'done') cancel.current?.focus()
  }, [phase])

  function changeOpen(open: boolean) {
    if (phase === 'running') return
    if (open && (disabled || plan.targets.length === 0)) return
    setTargets(open ? plan.targets : [])
    setResults([])
    setPhase('review')
    setStopping(false)
  }

  async function confirm() {
    if (running.current || phase !== 'review' || disabled) return
    const controller = new AbortController()
    running.current = controller
    stop.current = false
    setResults(targets.map(() => 'pending'))
    setPhase('running')
    await runCopyBatch(
      targets,
      controller.signal,
      () => stop.current,
      (index, result) => {
        setResults((previous) => previous.map((state, i) => (index === i ? result : state)))
      },
    )
    running.current = null
    void client.invalidateQueries({ queryKey: fileKeys.all })
    if (!controller.signal.aborted) setPhase('done')
  }

  return (
    <Dialog.Root open={targets.length > 0} onOpenChange={changeOpen}>
      <Dialog.Trigger asChild>
        <PillButton
          tone="quiet"
          ref={trigger}
          disabled={disabled || !plan.targets.length}
          title={plan.reason || undefined}
        >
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
            trigger.current?.focus()
          }}
        >
          <Dialog.Title className="text-title-large">Duplicate files</Dialog.Title>
          <Dialog.Description className="text-body-medium text-on-surface-variant">
            Copies stay in this folder. Existing files are never replaced.
          </Dialog.Description>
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
          <ul
            aria-label="Files to duplicate"
            className="min-h-0 divide-y divide-outline-variant overflow-auto"
          >
            {targets.map(({ source, label, name }, index) => (
              <li key={source} className="space-y-1 py-2 text-body-small wrap-anywhere">
                <p>{label}</p>
                <p className="text-on-surface-variant">Copy as: {name}</p>
                {phase !== 'review' && <p>{outcome[results[index] ?? 'pending']}</p>}
              </li>
            ))}
          </ul>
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
                <PillButton disabled={disabled} onClick={() => void confirm()}>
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

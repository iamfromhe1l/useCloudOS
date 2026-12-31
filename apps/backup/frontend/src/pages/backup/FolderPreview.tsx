import { Button } from '@usecloud/ui'
import { useLayoutEffect, useRef, useState } from 'react'

import { Destination } from '@/features/restore-copy'

import type { PageIdentity } from './comparePage'

// Presentation states only. No transport or write operation is attached.
type Result = 'conflict' | 'stale' | 'unavailable' | 'checked'
export type PreviewCheck = (
  snapshot: PageIdentity,
  destination: string,
  signal: AbortSignal,
) => Promise<Result>
const feedback = {
  conflict: 'Name conflict. Choose another folder.',
  stale: 'Snapshot changed. Reopen the snapshot.',
  unavailable: 'Cannot check this destination.',
  checked: 'Check complete. Nothing was written.',
  pending: 'Checking…',
  cancelled: 'Check cancelled.',
}

export function FolderPreview({
  identity,
  check,
}: {
  identity: PageIdentity
  check: PreviewCheck
}) {
  const [open, setOpen] = useState(false)
  const [folder, choose] = useState('')
  const [browsing, browse] = useState(false)
  const [status, setStatus] = useState<keyof typeof feedback>()
  const active = useRef<AbortController | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useLayoutEffect(
    () => () => {
      active.current?.abort()
      active.current = null
    },
    [],
  )
  function stop() {
    active.current?.abort()
    active.current = null
  }
  function close() {
    stop()
    choose('')
    browse(false)
    setStatus(undefined)
    setOpen(false)
    trigger.current?.focus()
  }
  async function toggle() {
    if (active.current) {
      stop()
      setStatus('cancelled')
      return
    }
    if (!folder || browsing || status === 'stale') return
    const task = new AbortController()
    active.current = task
    setStatus('pending')
    try {
      const outcome = await check(identity, folder, task.signal)
      if (active.current === task) setStatus(outcome)
    } catch {
      if (active.current === task) setStatus('unavailable')
    } finally {
      if (active.current === task) active.current = null
    }
  }
  return (
    <div
      role="group"
      aria-label="Folder preview"
      className="@container min-w-0 text-body-small wrap-anywhere"
      onKeyDownCapture={(e) => {
        if (open && !browsing && e.key === 'Escape') {
          e.stopPropagation()
          e.preventDefault()
          close()
        }
      }}
    >
      <Button
        ref={trigger}
        aria-expanded={open}
        className="max-w-full px-2 whitespace-normal"
        onClick={() => (open ? close() : setOpen(true))}
      >
        Preview restore
      </Button>
      {open && (
        <section
          aria-label="Folder restore preview"
          className="mt-2 grid min-w-0 gap-3 rounded-shape-large bg-surface-container p-3 text-on-surface @max-[14rem]:px-1 [&_button]:max-w-full [&_button]:whitespace-normal @max-[14rem]:[&_button]:px-1"
        >
          <h2 className="text-title-small">Check only · No files written</h2>
          <p>
            From snapshot
            <br />
            <bdi className="whitespace-pre-wrap">{identity.folder}</bdi>
          </p>
          {!browsing && (
            <p>
              {folder ? (
                <bdi className="whitespace-pre-wrap">
                  Shared{folder === '/' ? '/' : '/' + folder}
                </bdi>
              ) : (
                'Choose an existing Shared folder.'
              )}
            </p>
          )}
          <Destination
            locked={status === 'pending' || status === 'stale'}
            choose={choose}
            browsing={(value) => {
              if (value) {
                choose('')
                setStatus(undefined)
              }
              browse(value)
            }}
          />
          {!browsing && folder && (
            <Button
              tone={status === 'pending' ? 'neutral' : 'primary'}
              aria-disabled={status === 'stale'}
              onClick={toggle}
            >
              {status === 'pending' ? 'Cancel check' : 'Check folder'}
            </Button>
          )}
          <p role="status" className="empty:hidden">
            {status && feedback[status]}
          </p>
          <Button tone="quiet" onClick={close}>
            Close preview
          </Button>
        </section>
      )}
    </div>
  )
}

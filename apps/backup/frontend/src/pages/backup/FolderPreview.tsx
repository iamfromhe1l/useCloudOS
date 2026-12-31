import { Button, TextField } from '@usecloud/ui'
import { useId, useLayoutEffect, useRef, useState } from 'react'

import { Destination } from '@/features/restore-copy'

import type { PageIdentity } from './comparePage'
import { checkFolder, PlanError, previewRoute, type Totals } from './folderPlan'
const feedback = {
  pending: 'Checking…',
  cancelled: 'Check cancelled.',
  unavailable: 'Check unavailable. No result.',
  denied: 'Access denied. Choose the destination again.',
  changed:
    'Check blocked. Verify the snapshot, destination and name, or try again if Backup is busy.',
  limit: 'This selection exceeds the check limits.',
  timeout: 'Check timed out.',
  invalid: 'Cannot verify this selection.',
}
function failure(error: unknown) {
  const code = error instanceof PlanError ? error.status : 0
  if (code === 401 || code === 403) return 'denied'
  if (code === 409) return 'changed'
  if (code === 413) return 'limit'
  if (code === 408 || code === 504) return 'timeout'
  if ([400, 404, 422].includes(code)) return 'invalid'
  return 'unavailable'
}
export function FolderPreview({ identity }: { identity: PageIdentity }) {
  const notice = useId()
  const initial = identity.folder.split('/').at(-1)!
  const [name, rename] = useState(initial)
  const [open, setOpen] = useState(false)
  const [folder, choose] = useState('')
  const target = folder === '/' ? name : folder + '/' + name
  const valid = !!folder && !name.includes('/') && !!previewRoute(identity, target)
  const [browsing, browse] = useState(false)
  const [status, setStatus] = useState<keyof typeof feedback | Totals>()
  const active = useRef<AbortController | null>(null)
  const action = useRef<HTMLButtonElement>(null)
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
    rename(initial)
    setOpen(false)
    trigger.current?.focus()
  }
  async function toggle() {
    if (active.current) {
      stop()
      setStatus('cancelled')
      return
    }
    if (!valid || browsing) return
    const task = new AbortController()
    active.current = task
    setStatus('pending')
    const timer = window.setTimeout(() => {
      if (active.current === task) {
        stop()
        setStatus('timeout')
      }
    }, 45000)
    try {
      const outcome = await checkFolder(identity, target, task.signal)
      if (active.current === task) setStatus(outcome)
    } catch (error) {
      if (active.current === task) {
        const message = failure(error)
        if (message === 'denied') {
          choose('')
          rename(initial)
          if (action.current?.matches(':focus')) trigger.current?.focus()
        }
        setStatus(message)
      }
    } finally {
      window.clearTimeout(timer)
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
          <h2 className="text-title-small">Preview only</h2>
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
            locked={status === 'pending'}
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
            <>
              <TextField
                variant="filled"
                label="New folder name"
                value={name}
                disabled={status === 'pending'}
                onChange={(e) => {
                  rename(e.target.value)
                  setStatus(undefined)
                }}
              />
              {valid ? (
                <p>
                  Proposed path
                  <br />
                  <bdi className="whitespace-pre-wrap">Shared/{target}</bdi>
                </p>
              ) : (
                <p role="status">Choose a shorter path or a valid, visible folder name.</p>
              )}
              <p className="text-on-surface-variant">
                Up to 256 entries, 8 MiB of files and 64 KiB of names.
              </p>
              <p id={notice}>Reads full archive (up to 1 GiB). No writes or reservations.</p>
              <Button
                ref={action}
                aria-describedby={notice}
                tone={status === 'pending' ? 'neutral' : 'primary'}
                disabled={!valid}
                onClick={toggle}
              >
                {status === 'pending' ? 'Cancel check' : 'Check folder'}
              </Button>
            </>
          )}
          <p role="status" className="empty:hidden">
            {typeof status === 'object' ? (
              <>
                <strong>Name was free at check time</strong>
                <br />
                Files {status.files} · Folders {status.directories} (including root) · Bytes{' '}
                {status.bytes.toLocaleString()}
              </>
            ) : (
              status && feedback[status]
            )}
          </p>
          <Button tone="quiet" onClick={close}>
            Close preview
          </Button>
        </section>
      )}
    </div>
  )
}

import { useQueryClient } from '@tanstack/react-query'
import { Dialog, DialogFrame } from '@usecloud/ui/overlays'
import { useLayoutEffect, useRef, useState } from 'react'

import { containerKeys, type ContainerSummary, inPortReadScope } from '@/entities/container'
import { ApiError } from '@/shared/api'
import { PillButton } from '@/shared/ui'

import { readPorts, selectionLimit } from './read'

type Report = Awaited<ReturnType<typeof readPorts>>
const field = 'min-h-11 w-full min-w-0 rounded-shape-control border border-outline bg-surface px-3'
function Results({ report }: { report: Report }) {
  const [number, setNumber] = useState('')
  const matches = report.rows.filter((row) =>
    [row.host_port, row.container_port].some((port) => String(port).includes(number)),
  )
  return (
    <>
      {report.missing.length > 0 && (
        <div className="rounded-shape-panel bg-surface-container-highest p-3">
          <strong>Unknown ({report.missing.length})</strong>
          <p>
            Stopped, changed or unavailable: {report.missing.map((i) => i.name || i.id).join(', ')}
          </p>
        </div>
      )}
      {report.rows.length > 0 && (
        <label>
          Find host or internal port
          <input
            className={field}
            inputMode="numeric"
            maxLength={5}
            value={number}
            onChange={(e) => setNumber(e.target.value)}
          />
        </label>
      )}
      <p role="status">
        {report.rows.length
          ? matches.length + ' of ' + report.rows.length + ' mappings'
          : report.missing.length
            ? 'No confirmed mappings'
            : 'No published ports reported'}
      </p>
      <ul className="grid min-w-0 gap-1">
        {matches.map((row) => (
          <li
            key={[row.item.id, row.host_port, row.protocol, row.container_port].join('/')}
            className="min-w-0 rounded-shape-panel-inner bg-surface p-3"
          >
            <div className="flex flex-wrap items-center gap-x-3">
              <strong className="text-title-medium text-primary">
                Host {row.host_port}/{row.protocol}
              </strong>
              <span>Internal {row.container_port}</span>
            </div>
            {row.item.name || row.item.id}
            {row.repeated && (
              <strong className="block text-label-large">Repeated host port · Review</strong>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}
function Review({ items, restore }: { items: ContainerSummary[]; restore: () => void }) {
  const [ids, setIds] = useState<string[]>([])
  const [report, setReport] = useState<Report>()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const active = useRef<AbortController | null>(null)
  useLayoutEffect(() => () => active.current?.abort(), [])
  function cancel() {
    active.current?.abort()
    active.current = null
    setBusy(false)
    setMessage('Review cancelled.')
  }
  async function run() {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setMessage('Reading selected containers…')
    const timeout = setTimeout(() => {
      if (active.current === controller) {
        cancel()
        setMessage('Review timed out.')
      }
    }, 12000)
    try {
      const result = await readPorts(
        items.filter((i) => ids.includes(i.id)),
        controller.signal,
      )
      if (!controller.signal.aborted) {
        setReport(result)
        setMessage('')
      }
    } catch (error) {
      if (!controller.signal.aborted)
        setMessage(
          error instanceof ApiError && [401, 403].includes(error.status)
            ? 'Access denied. Refresh the inventory.'
            : 'Review unavailable.',
        )
    } finally {
      clearTimeout(timeout)
      if (active.current === controller) {
        active.current = null
        setBusy(false)
      }
    }
  }
  return (
    <DialogFrame
      className="published-ports"
      onCloseAutoFocus={(event) => {
        event.preventDefault()
        restore()
      }}
      title="Published ports"
      description="Selected containers only. Addresses are unknown. Repeated ports don’t prove conflicts or reachability."
      actions={
        <Dialog.Close asChild>
          <PillButton tone="quiet">Close</PillButton>
        </Dialog.Close>
      }
    >
      <div className="grid min-w-0 gap-3 text-body-medium">
        <PillButton
          tone="primary"
          disabled={!ids.length}
          onClick={() => {
            if (report) setReport(undefined)
            else if (busy) cancel()
            else void run()
          }}
        >
          {report ? 'Change selection' : busy ? 'Cancel review' : 'Review ports'}
        </PillButton>
        {message && <p role="status">{message}</p>}
        {report ? (
          <Results report={report} />
        ) : (
          <fieldset disabled={busy} className="min-w-0">
            <legend className="mb-2">
              Select up to {selectionLimit} · {ids.length} selected
            </legend>
            <div className="grid max-h-[40dvh] gap-1 overflow-auto">
              {items.map((item) => (
                <label
                  key={item.id}
                  className="flex min-h-11 min-w-0 items-center gap-3 rounded-shape-panel-inner bg-surface px-3 py-2 has-checked:bg-secondary-container has-checked:text-on-secondary-container"
                >
                  <input
                    type="checkbox"
                    checked={ids.includes(item.id)}
                    disabled={ids.length >= selectionLimit && !ids.includes(item.id)}
                    onChange={(e) =>
                      setIds(
                        e.target.checked ? [...ids, item.id] : ids.filter((id) => id !== item.id),
                      )
                    }
                  />
                  <span>
                    {item.name || item.id} · {item.state}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
      </div>
    </DialogFrame>
  )
}
export function PublishedPorts({
  items,
  fallback,
}: {
  items: ContainerSummary[]
  fallback?: () => void
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  function restore() {
    if (trigger.current?.isConnected) trigger.current.focus()
    else fallback?.()
  }
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  if (
    !inPortReadScope(client, containerKeys.all) ||
    !items.length ||
    new Set(items.map((i) => i.id)).size !== items.length
  )
    return null
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <PillButton ref={trigger} tone="tonal">
          Ports
        </PillButton>
      </Dialog.Trigger>
      {open && <Review items={items} restore={restore} />}
    </Dialog.Root>
  )
}

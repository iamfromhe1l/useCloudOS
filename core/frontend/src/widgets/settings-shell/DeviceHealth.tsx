import { useLayoutEffect, useRef, useState } from 'react'

import { type Inventory, readDiskHealth, type StorageDevice } from '@/entities/storage'
import { ApiError } from '@/shared/api'
import { Icon, PillButton, SelectField, StatusChip, TonalSurface } from '@/shared/ui'

type Reading = Awaited<ReturnType<typeof readDiskHealth>>
const messages = {
  partial: 'Incomplete reading',
  stale: 'Reading out of date',
  unknown: 'Health unknown',
  denied: 'Health access denied',
  unsupported: 'Health reporting unsupported',
  timeout: 'Check timed out',
  unavailable: 'Health unavailable',
  missing: 'Disk not found. Refresh devices.',
  invalid: 'Refresh devices and select a disk.',
  pending: 'Checking disk…',
  cancelled: 'Check cancelled.',
  idle: 'Check one disk at a time.',
}
function Observation({ reading }: { reading: Reading }) {
  const { health: h, model, name } = reading
  return (
    <div className="grid min-w-0 gap-2 rounded-shape-panel-inner bg-surface-container p-1 @xs:p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong className="min-w-0 text-title-medium">{model ? model + ' · ' + name : name}</strong>
        {'observed_at' in h && (
          <time dateTime={h.observed_at} className="text-body-small text-on-surface-variant">
            Observed {new Date(h.observed_at).toLocaleString()}
          </time>
        )}
      </div>
      {'observed_at' in h && h.status !== 'standby' ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid min-w-0 justify-items-start gap-2">
            <StatusChip
              className="rounded-shape-control @max-[8rem]:px-1 @xs:rounded-shape-pill"
              tone={h.status === 'passed' ? 'info' : 'error'}
            >
              {h.status === 'partial'
                ? 'Attention needed'
                : h.status === 'failed'
                  ? 'Current check failed'
                  : 'Current check passed'}
            </StatusChip>
            {h.status === 'partial' && <span>Partial reading · Current check failed</span>}
            {h.history_warning ? (
              <StatusChip
                className="rounded-shape-control @max-[8rem]:px-1 @xs:rounded-shape-pill"
                tone="warning"
              >
                Previous warning
              </StatusChip>
            ) : (
              <span className="text-body-small">History unknown</span>
            )}
          </div>
          {h.temperature_c === undefined ? (
            <span className="text-body-small">Temperature unknown</span>
          ) : (
            <strong className="text-title-large tabular-nums">{h.temperature_c} °C</strong>
          )}
        </div>
      ) : h.status === 'standby' ? (
        <span>Standby · Health not assessed</span>
      ) : (
        <span>{messages[h.status]}</span>
      )}
    </div>
  )
}

export function DeviceHealth({
  devices,
  replaceInventory,
  onDenied,
}: {
  devices: StorageDevice[]
  replaceInventory: (inventory: Inventory) => boolean
  onDenied: (focused: boolean) => void
}) {
  const disks = devices.filter((d) => d.kind === 'disk')
  const [name, select] = useState('')
  const [state, set] = useState<Reading | keyof typeof messages>('idle')
  const active = useRef<AbortController | null>(null)
  const panel = useRef<HTMLElement>(null)
  function stop() {
    const controller = active.current
    active.current = null
    controller?.abort()
  }
  useLayoutEffect(() => {
    function offline() {
      stop()
      set('unavailable')
    }
    window.addEventListener('offline', offline)
    return () => {
      window.removeEventListener('offline', offline)
      stop()
    }
  }, [])
  if (!disks.length) return null
  async function run() {
    if (active.current || !disks.some((d) => d.name === name)) return
    const controller = new AbortController()
    active.current = controller
    set('pending')
    const timer = window.setTimeout(() => {
      if (active.current === controller) {
        stop()
        set('timeout')
      }
    }, 8000)
    try {
      const reading = await readDiskHealth(name, controller.signal)
      if (active.current === controller)
        set(replaceInventory(reading.inventory) ? reading : 'unavailable')
    } catch (error) {
      if (active.current !== controller) return
      const code = error instanceof ApiError ? error.status : 0
      if (code === 401 || code === 403)
        onDenied(panel.current?.contains(document.activeElement) === true)
      else set(code === 404 ? 'missing' : code === 400 ? 'invalid' : 'unavailable')
    } finally {
      window.clearTimeout(timer)
      if (active.current === controller) active.current = null
    }
  }
  return (
    <section aria-label="Drive health" ref={panel} className="@max-[8rem]:-mx-2">
      <TonalSurface className="grid gap-3 rounded-shape-panel-inner bg-surface p-1 @xs:p-3">
        <h4 className="flex flex-wrap items-center gap-2 text-title-medium font-semibold">
          <Icon name="hardDrive" className="size-5" />
          Drive health
        </h4>
        <div className="flex min-w-0 flex-wrap items-end gap-2">
          <div className="max-w-sm min-w-0 flex-1 basis-48">
            <SelectField
              label="Disk"
              className="@max-[8rem]:px-1!"
              value={name}
              onChange={(e) => {
                stop()
                select(e.currentTarget.value)
                set('idle')
              }}
            >
              <option value="">Select disk</option>
              {disks.map((d) => (
                <option key={d.name} value={d.name}>
                  {d.name}
                </option>
              ))}
            </SelectField>
          </div>
          {name.length > 7 && (
            <strong className="min-w-0 basis-full text-center text-label-large wrap-anywhere @min-[8rem]:hidden">
              {name}
            </strong>
          )}
          <PillButton
            tone="tonal"
            disabled={!name}
            onClick={() => {
              if (state === 'pending') {
                stop()
                set('cancelled')
              } else void run()
            }}
          >
            {state === 'pending'
              ? 'Cancel check'
              : state === 'idle'
                ? 'Check health'
                : 'Check again'}
          </PillButton>
        </div>
        <div role="status" aria-atomic="true" className="min-w-0 text-body-small">
          {typeof state === 'string' ? messages[state] : <Observation reading={state} />}
        </div>
      </TonalSurface>
    </section>
  )
}

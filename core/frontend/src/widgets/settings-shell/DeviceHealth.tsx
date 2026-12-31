import { type Ref, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'

import { backingPaths, type Inventory, readDiskHealth } from '@/entities/storage'
import { ApiError } from '@/shared/api'
import { Icon, PillButton, SelectField, StatusChip, TonalSurface } from '@/shared/ui'

import { locationTitle } from './StoragePaths'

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

function DiskLocation({
  inventory,
  name,
  selected = false,
}: {
  inventory: Inventory
  name: string
  selected?: boolean
}) {
  const paths = backingPaths(inventory, false)
  const match = paths?.locations.find((d) => d.name === name)
  if (!paths || !match)
    return <p>{paths?.complete ? 'Not on observed System or Data paths' : 'Location unknown'}</p>
  return (
    <>
      <p>
        {selected ? 'Selected' : 'In this reading'} · {locationTitle(match)}
        {!paths.complete && ' · Incomplete paths'}
      </p>
      {!selected && (
        <details>
          <summary className="cursor-pointer py-2 text-label-large">Example paths</summary>
          {match.system && (
            <p>
              {paths.system.root === paths.data.root ? 'System and Data' : 'System'} ·{' '}
              <code>{match.system.join(' → ')}</code>
            </p>
          )}
          {match.data && paths.system.root !== paths.data.root && (
            <p>
              Data · <code>{match.data.join(' → ')}</code>
            </p>
          )}
        </details>
      )}
    </>
  )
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
      <DiskLocation inventory={reading.inventory} name={name} />
    </div>
  )
}

export function DeviceHealth({
  inventory,
  ref,
  replaceInventory,
  onDenied,
}: {
  inventory: Inventory
  ref: Ref<(disk?: string) => void>
  replaceInventory: (inventory: Inventory) => boolean
  onDenied: (focused: boolean) => void
}) {
  const disks = inventory.devices.filter((d) => d.kind === 'disk')
  const [name, select] = useState('')
  const [state, set] = useState<Reading | keyof typeof messages>('idle')
  const active = useRef<AbortController | null>(null)
  const panel = useRef<HTMLElement>(null)
  const picker = useRef<HTMLSelectElement>(null)
  function stop() {
    const controller = active.current
    active.current = null
    controller?.abort()
  }
  useLayoutEffect(() => {
    function offline() {
      stop()
      if (panel.current?.querySelector('details:focus-within')) picker.current?.focus()
      set('unavailable')
    }
    window.addEventListener('offline', offline)
    return () => {
      window.removeEventListener('offline', offline)
      stop()
    }
  }, [])
  function choose(disk: string) {
    stop()
    select(disk)
    set('idle')
  }
  useImperativeHandle(ref, () => (disk) => {
    if (disk !== undefined && !disks.some((d) => d.name === disk)) return
    if (disk !== undefined && disk !== name) choose(disk)
    picker.current?.focus()
    picker.current?.scrollIntoView({ block: 'center' })
  })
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
              ref={picker}
              label="Disk"
              className="@max-[8rem]:px-1!"
              value={name}
              onChange={(e) => choose(e.currentTarget.value)}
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
          {state === 'idle' && name ? (
            <DiskLocation inventory={inventory} name={name} selected />
          ) : typeof state === 'string' ? (
            messages[state]
          ) : (
            <Observation reading={state} />
          )}
        </div>
      </TonalSurface>
    </section>
  )
}

import { useId, useRef, useState } from 'react'

import { type StorageDevice, useStorageDevices } from '@/entities/storage'
import { formatBytes } from '@/shared/lib'
import { Icon, PillButton, StatusChip } from '@/shared/ui'

import { DeviceActivity } from './DeviceActivity'
import { DeviceHealth } from './DeviceHealth'
import { DeviceLinks } from './DeviceLinks'
import { StoragePlacement } from './StoragePlacement'

const kinds = {
  disk: 'Disk',
  partition: 'Partition',
  virtual: 'Virtual device',
  unknown: 'Unknown device',
}
const mounts = {
  'read-only': 'Mounted read-only',
  'read-write': 'Mounted read-write',
  mixed: 'Mixed mount modes',
  unknown: 'Mount unknown',
  'not-observed': 'No direct mount seen',
}

function DeviceRow({ device: d }: { device: StorageDevice }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-shape-control bg-surface p-3 @2xl:grid @2xl:grid-cols-[1fr_7rem_17rem]">
      <div className="flex min-w-0 flex-1 basis-48 flex-wrap items-center gap-3">
        <span
          className={
            d.kind === 'disk'
              ? 'grid size-10 shrink-0 place-items-center rounded-shape-panel-inner bg-primary-container text-on-primary-container'
              : 'grid size-8 shrink-0 place-items-center rounded-shape-pill bg-surface-container-high text-on-surface-variant'
          }
        >
          <Icon name="hardDrive" className="size-5" />
        </span>
        <div className="min-w-0 flex-1 basis-24">
          <h4 className="text-title-medium font-semibold">{d.model || d.name}</h4>
          <p className="text-body-small text-on-surface-variant">
            {[
              d.model && d.name,
              d.parent ? 'Partition of ' + d.parent : kinds[d.kind],
              d.transport,
              d.removable && 'Removable',
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </div>
      <strong className="text-title-medium tabular-nums @2xl:text-right">
        {d.size_bytes === undefined ? 'Size unknown' : formatBytes(d.size_bytes)}
      </strong>
      <div className="flex flex-wrap items-center gap-1 text-body-small @2xl:justify-end">
        {d.system_mount && <StatusChip tone="info">System /</StatusChip>}
        {d.data_mount && <StatusChip tone="info">Data /data</StatusChip>}
        <StatusChip tone={d.mount === 'read-only' ? 'warning' : 'neutral'}>
          {mounts[d.mount]}
        </StatusChip>
      </div>
    </li>
  )
}

function Reading({ adminId }: { adminId: string }) {
  const query = useStorageDevices(adminId)
  const choose = useRef<((name?: string) => void) | null>(null)
  const refresh = useRef<HTMLButtonElement>(null)
  const denied = query.data?.denied
  const data = query.data?.inventory
  const busy = query.fetchStatus !== 'idle'
  const stale = busy || query.isError
  const devices = data?.devices ?? []
  function deny(focused: boolean) {
    if (focused) refresh.current?.focus()
    query.deny()
  }
  const primaryRows = devices.filter((d) => d.kind !== 'virtual')
  const virtual = devices.filter((d) => d.kind === 'virtual')
  const row = (d: StorageDevice) => <DeviceRow key={d.name} device={d} />
  return (
    <div className="mt-3 grid min-w-0 gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="status" className="flex flex-wrap items-center gap-2 text-body-small">
          {data && (
            <StatusChip tone={stale || data.partial ? 'warning' : 'info'}>
              {stale ? 'Last known' : data.partial ? 'Partial reading' : 'Last read'}
            </StatusChip>
          )}
          {data && (
            <span>
              {devices.length} reported ·{' '}
              {new Date(query.dataUpdatedAt).toLocaleString(undefined, {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          )}
          {busy &&
            (query.fetchStatus === 'paused' ? 'Waiting for connection…' : 'Reading devices…')}
        </div>
        <PillButton
          tone="neutral"
          ref={refresh}
          aria-disabled={busy || undefined}
          onClick={() => {
            if (!busy) void query.refetch()
          }}
        >
          {query.isError || denied ? 'Retry devices' : 'Refresh devices'}
        </PillButton>
      </div>
      {(query.isError || denied) && (
        <p role="alert" className="text-body-medium text-error">
          {denied
            ? 'Device access denied.'
            : data
              ? 'Refresh failed. These devices may have changed.'
              : 'Device inventory unavailable.'}
        </p>
      )}
      {data?.partial && (
        <p className="text-body-small">
          {data.truncated
            ? 'Device limit reached. Some devices are omitted.'
            : 'Some devices or mount details could not be confirmed.'}
        </p>
      )}
      {data && (
        <StoragePlacement reading={data} stale={stale} choose={(name) => choose.current?.(name)} />
      )}
      {data && !devices.length && !data.partial && !stale && <p>No block devices reported.</p>}
      {!!primaryRows.length && (
        <ul className="grid gap-1" aria-label="Disks and partitions">
          {primaryRows.map(row)}
        </ul>
      )}
      {data && devices.length > 0 && <DeviceLinks reading={data} stale={stale} />}
      {!!virtual.length && (
        <details>
          <summary className="cursor-pointer py-3 text-label-large">
            Virtual devices ({virtual.length})
          </summary>
          <ul className="grid gap-1">{virtual.map(row)}</ul>
        </details>
      )}
      {data && !stale && devices.length > 0 && (
        <>
          <DeviceActivity
            health={devices.some((d) => d.kind === 'disk') ? () => choose.current?.() : undefined}
            key={query.dataUpdatedAt}
            onDenied={deny}
          />
          <DeviceHealth
            key={query.data?.generation}
            replaceInventory={query.replaceInventory}
            ref={choose}
            inventory={data}
            onDenied={deny}
          />
        </>
      )}
      <p className="text-body-small text-on-surface-variant">
        Direct mounts only. Device sizes overlap and do not indicate free space or drive health.
      </p>
    </div>
  )
}

export function StorageInventory({ adminId }: { adminId: string }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <section
      aria-label="Storage devices"
      className="@container min-w-0 rounded-shape-panel-inner bg-surface-container-high p-3 [overflow-wrap:anywhere]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-title-medium font-semibold">Storage devices</h3>
        <PillButton
          tone={open ? 'quiet' : 'primary'}
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          {open ? 'Hide devices' : 'View devices'}
        </PillButton>
      </div>
      <div id={id}>{open && <Reading key={adminId} adminId={adminId} />}</div>
    </section>
  )
}

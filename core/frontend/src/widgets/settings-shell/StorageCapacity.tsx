import { useState } from 'react'

import type { Filesystem } from '@/entities/storage'
import { formatBytes } from '@/shared/lib'
import { PillButton, TextField, TonalSurface } from '@/shared/ui'

import { capacityAt, estimate, transferBytes } from './storage-capacity'

function location(path: string) {
  return path === '/' ? 'System space' : path === '/data' ? 'Data space' : 'Other space · ' + path
}

function outcome(row: Filesystem, bytes: number) {
  const result = estimate(row, bytes)
  if (!result) return 'Cannot estimate from this reading.'
  const amount = formatBytes(Math.abs(result.remaining))
  switch (result.status) {
    case 'short':
      return amount + ' short. Reduce the transfer size.'
    case 'none':
      return 'No margin left. Allow extra space before copying.'
    case 'low':
      return amount + ' would remain. This leaves 10% or less available.'
    case 'above':
      return amount + ' would remain before overhead.'
  }
}

export function StorageEstimate({ rows, current }: { rows: Filesystem[]; current: boolean }) {
  const [input, setInput] = useState('')
  const bytes = transferBytes(input)
  return (
    <TonalSurface className="space-y-2">
      <h3 className="text-title-medium font-semibold">Will a transfer fit?</h3>
      <p id="transfer-help" className="text-body-small text-on-surface-variant">
        1 GB = 1,024 MB. Compare one size with each location separately. Nothing is copied or
        reserved. Access, quotas and temporary files can change what fits.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1">
          <TextField
            label="Transfer size (GB)"
            inputMode="decimal"
            autoComplete="off"
            aria-describedby="transfer-help"
            placeholder="e.g. 2.5"
            value={input}
            onChange={(event) => setInput(event.target.value)}
          />
        </div>
        <PillButton
          tone="quiet"
          onClick={(event) => {
            setInput('')
            event.currentTarget.parentElement?.querySelector('input')?.focus()
          }}
        >
          Clear size
        </PillButton>
      </div>
      <div role="status" className="text-body-medium wrap-anywhere">
        {input.trim() &&
          (!bytes ? (
            <p>Enter a positive size below 8,388,608 GB with up to three decimal places.</p>
          ) : !current ? (
            <p>Estimate paused until storage readings are confirmed.</p>
          ) : (
            <ul className="space-y-1">
              {rows.map((row) => (
                <li key={row.mount_point}>
                  <strong>{location(row.mount_point)}</strong> ·{' '}
                  {row.mount_mode === 'read-only' && (
                    <strong>Read-only · space estimate only. </strong>
                  )}
                  {outcome(row, bytes)}
                </li>
              ))}
            </ul>
          ))}
      </div>
    </TonalSurface>
  )
}

function showDiagnostics() {
  try {
    return window.localStorage.getItem('usecloudos-settings-developer-visibility') === 'true'
  } catch {
    return false
  }
}

export function LocationAdvice({ row, current }: { row: Filesystem; current: boolean }) {
  const capacity = capacityAt(row)
  const path = row.mount_point
  const [technical] = useState(showDiagnostics)
  return (
    <div className="space-y-2 text-body-small wrap-anywhere">
      <p className="text-on-surface-variant">
        {path === '/'
          ? 'System files and updates may need room here.'
          : path === '/data'
            ? 'Data location. App and backup destinations are not reported.'
            : 'The purpose of this location is unknown.'}
      </p>
      {current &&
        (!capacity ? (
          <p>Capacity unknown. Refresh to check these readings.</p>
        ) : capacity.available === 0 ? (
          <p className="font-semibold text-error">
            No available space reported. Avoid new transfers here until space is available.
          </p>
        ) : capacity.available <= capacity.total / 10 ? (
          <p className="font-semibold">
            Low available space · 10% or less. Review large transfers before continuing.
          </p>
        ) : null)}
      {technical && capacity && (
        <dl className="space-y-1 border-t border-outline-variant pt-2">
          {current && (row.mount_mode === 'read-only' || row.mount_mode === 'read-write') && (
            <>
              <dt className="font-semibold">Mount mode at {path}</dt>
              <dd>{row.mount_mode} · Reported by Core without a write test.</dd>
            </>
          )}
          <dt className="font-semibold">{current ? 'Reported bytes' : 'Last known bytes'}</dt>
          <dd>
            Capacity {capacity.total} · Used {capacity.used} · Available {capacity.available}
          </dd>
          <dt className="font-semibold">Free but unavailable (bytes)</dt>
          <dd>
            {capacity.excluded} · Capacity minus used and available. The cause is not reported.
          </dd>
        </dl>
      )}
    </div>
  )
}

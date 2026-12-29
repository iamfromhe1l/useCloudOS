import { useLayoutEffect, useRef, useState } from 'react'

import { type ActivityRow, measureActivity } from '@/entities/storage'
import { ApiError } from '@/shared/api'
import { formatBytes } from '@/shared/lib'
import { PillButton, StatusChip } from '@/shared/ui'

type Result = 'idle' | 'pending' | 'unknown' | { rows: ActivityRow[]; time: string }

export function DeviceActivity({ onDenied }: { onDenied: (focused: boolean) => void }) {
  const [result, set] = useState<Result>('idle')
  const active = useRef<AbortController | null>(null)
  const panel = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    function clear() {
      active.current?.abort()
      active.current = null
    }
    function offline() {
      clear()
      set('unknown')
    }
    window.addEventListener('offline', offline)
    return () => {
      window.removeEventListener('offline', offline)
      clear()
    }
  }, [])
  async function run() {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    set('pending')
    const timer = window.setTimeout(() => controller.abort(), 5000)
    try {
      const rows = await measureActivity(controller.signal)
      if (active.current === controller)
        set(controller.signal.aborted ? 'unknown' : { rows, time: new Date().toLocaleTimeString() })
    } catch (error) {
      if (active.current !== controller) return
      if (error instanceof ApiError && [401, 403].includes(error.status))
        onDenied(panel.current?.contains(document.activeElement) === true)
      else set('unknown')
    } finally {
      clearTimeout(timer)
      if (active.current === controller) active.current = null
    }
  }
  const pending = result === 'pending'
  return (
    <section
      ref={panel}
      aria-label="Device activity"
      className="grid min-w-0 gap-2 rounded-shape-panel-inner bg-surface p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-title-medium font-semibold">Device activity</h4>
        <PillButton tone="primary" aria-disabled={pending || undefined} onClick={() => void run()}>
          Measure activity
        </PillButton>
      </div>
      <div role="status" className="text-body-small text-on-surface-variant">
        {typeof result === 'object' ? (
          <>Last sample · {result.time} · I/O can overlap.</>
        ) : pending ? (
          'Measuring…'
        ) : result === 'unknown' ? (
          'Activity unknown. Check the device list and try again.'
        ) : (
          'One sample · About 1 second'
        )}
      </div>
      {typeof result === 'object' && (
        <ul className="grid min-w-0 gap-1">
          {result.rows.map(({ name, rate }) => (
            <li
              key={name}
              className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-shape-panel-inner bg-surface-container p-3"
            >
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <strong className="text-label-large">{name}</strong>
                {rate && (
                  <span className="text-body-small text-on-surface-variant">
                    {rate.milliseconds} ms
                  </span>
                )}
              </div>
              {rate ? (
                <dl className="grid min-w-0 grow basis-56 gap-2 text-body-small @xs:grid-cols-2 @md:grow-0">
                  {(
                    [
                      ['Read', rate.read_bps],
                      ['Write', rate.write_bps],
                    ] as const
                  ).map(([label, bps]) => (
                    <div key={label}>
                      <dt className="text-on-surface-variant">{label}</dt>
                      <dd className="text-title-medium font-semibold text-primary tabular-nums">
                        {formatBytes(bps)}/s
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <StatusChip tone="neutral">Unknown</StatusChip>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

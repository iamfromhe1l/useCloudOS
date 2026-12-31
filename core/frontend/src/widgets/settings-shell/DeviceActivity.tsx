import { useLayoutEffect, useRef, useState } from 'react'

import { measureActivity } from '@/entities/storage'
import { ApiError } from '@/shared/api'
import { formatBytes } from '@/shared/lib'
import { PillButton, StatusChip } from '@/shared/ui'

type Result =
  'idle' | 'pending' | 'unknown' | (Awaited<ReturnType<typeof measureActivity>> & { time: string })

export function DeviceActivity({
  onDenied,
  health,
}: {
  health?: (() => void) | undefined
  onDenied: (focused: boolean) => void
}) {
  const [result, set] = useState<Result>('idle')
  const [scope, select] = useState<'all' | 'system' | 'data'>('all')
  const trigger = useRef<HTMLButtonElement>(null)
  function cancel() {
    const controller = active.current
    active.current = null
    controller?.abort()
    set('idle')
    trigger.current?.focus()
  }
  const cancelButton = useRef<HTMLButtonElement>(null)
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
      const sample = await measureActivity(controller.signal)
      if (active.current === controller)
        set(
          controller.signal.aborted
            ? 'unknown'
            : { ...sample, time: new Date().toLocaleTimeString() },
        )
    } catch (error) {
      if (active.current !== controller) return
      if (error instanceof ApiError && [401, 403].includes(error.status))
        onDenied(panel.current?.contains(document.activeElement) === true)
      else set('unknown')
    } finally {
      clearTimeout(timer)
      if (active.current === controller) {
        active.current = null
        if (document.activeElement === cancelButton.current) trigger.current?.focus()
      }
    }
  }
  const pending = result === 'pending'
  return (
    <section
      ref={panel}
      aria-label="Device activity"
      className="grid min-w-0 gap-2 rounded-shape-panel-inner bg-surface p-1 @max-[8rem]:-mx-2 @xs:p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-title-medium font-semibold">Device activity</h4>
        <PillButton
          ref={trigger}
          tone="primary"
          aria-disabled={pending || undefined}
          onClick={() => void run()}
        >
          Measure activity
        </PillButton>
        {pending && (
          <PillButton ref={cancelButton} onClick={cancel}>
            Cancel measurement
          </PillButton>
        )}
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
        <>
          <div role="group" aria-label="Sample location" className="flex flex-wrap gap-1">
            {(['all', 'system', 'data'] as const).map((key) => (
              <PillButton
                key={key}
                aria-pressed={scope === key}
                tone={scope === key ? 'primary' : 'quiet'}
                onClick={() => select(key)}
              >
                {key === 'all' ? 'All devices' : key === 'system' ? 'System' : 'Data'}
              </PillButton>
            ))}
          </div>
          {scope !== 'all' && !result.locations ? (
            <p className="text-body-small">
              Location unknown in this sample. Check All devices or measure again.
            </p>
          ) : (
            <>
              {scope !== 'all' && (
                <p className="text-body-small text-on-surface-variant">
                  Mount first, then backing devices. Rates cover each device, including other
                  workloads.
                </p>
              )}
              <ul className="grid min-w-0 gap-1">
                {(scope === 'all'
                  ? result.rows.map((row) => ({ ...row, kind: '', shared: false }))
                  : result.locations![scope]
                ).map(({ name, rate, kind, shared }, index) => (
                  <li
                    key={name}
                    className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-shape-panel-inner bg-surface-container p-1 @min-[14rem]:p-2 @xs:p-3"
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <strong className="text-label-large wrap-anywhere">{name}</strong>
                      {kind && (
                        <span className="text-body-small">
                          {index === 0 ? 'Mount · ' : ''}
                          {kind}
                          {shared ? ' · System + Data' : ''}
                        </span>
                      )}
                      {rate && (
                        <span className="text-body-small text-on-surface-variant">
                          {rate.milliseconds} ms
                        </span>
                      )}
                    </div>
                    {rate ? (
                      <dl className="grid min-w-0 grow basis-56 gap-2 text-body-small @min-[14rem]:grid-cols-2 @md:grow-0">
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
              {scope !== 'all' && health && (
                <PillButton onClick={health}>Go to drive health</PillButton>
              )}
            </>
          )}
        </>
      )}
    </section>
  )
}

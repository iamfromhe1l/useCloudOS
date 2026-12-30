import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

import { formatPercentage } from '@/shared/lib'
import { PillButton, SelectField } from '@/shared/ui'

import { observeResources, type Sample } from './resource-session'

function time(at: number) {
  return new Date(at).toLocaleTimeString([], { hour12: false })
}

function Timeline({ sample }: { sample: Sample }) {
  const readings = sample.events.flatMap(({ reading }) => (reading ? [reading] : []))
  return (
    <>
      <p role="status" className="text-body-small text-on-surface-variant">
        {sample.ended === undefined ? 'Observing' : 'Stopped'} · {time(sample.started)}
        {sample.ended !== undefined && ' – ' + time(sample.ended)} · {readings.length}{' '}
        {readings.length === 1 ? 'reading' : 'readings'}
        {sample.truncated && ' · Last 60 entries only'}
      </p>
      {readings.length > 0 && (
        <dl className="grid gap-1 rounded-shape-panel-inner bg-surface-container-high p-2 text-body-small tabular-nums">
          {(['cpu', 'ram'] as const).map((key) => {
            const values = readings.map((r) => r[key])
            return (
              <div key={key} className="flex flex-wrap justify-between gap-x-2">
                <dt className="font-semibold">{key.toUpperCase()}</dt>
                <dd>Min {formatPercentage(Math.min(...values))}</dd>
                <dd>Max {formatPercentage(Math.max(...values))}</dd>
              </div>
            )
          })}
        </dl>
      )}
      {sample.events.length > 0 && (
        <ol
          aria-label="Recent readings, newest first"
          className="grid gap-2 text-body-small tabular-nums"
        >
          {sample.events
            .slice()
            .reverse()
            .map(({ at, reading }, i) => (
              <li
                key={sample.events.length - i}
                className="grid gap-x-3 gap-y-1 border-t border-outline-variant pt-1 @min-[18rem]:grid-cols-[auto_1fr_1fr]"
              >
                <time>{time(at)}</time>
                {reading ? (
                  (['cpu', 'ram'] as const).map((key) => (
                    <div key={key}>
                      {key.toUpperCase()} {formatPercentage(reading[key])}
                      <div
                        aria-hidden
                        className="mt-1 h-1 rounded-full bg-surface-container-highest"
                      >
                        <div
                          className={
                            key === 'cpu' ? 'h-full rounded-full bg-primary' : 'h-full bg-secondary'
                          }
                          style={{ width: reading[key] + '%' }}
                        />
                      </div>
                    </div>
                  ))
                ) : (
                  <span className="text-on-surface-variant">Gap · No reading</span>
                )}
              </li>
            ))}
        </ol>
      )}
    </>
  )
}

export function ResourceSample() {
  const client = useQueryClient()
  const [minutes, setMinutes] = useState(1)
  const [sample, update] = useState<Sample>()
  const [unavailable, setUnavailable] = useState(false)
  const session = useRef<ReturnType<typeof observeResources>>(undefined)
  useEffect(() => () => session.current?.dispose(), [])
  const active = sample && sample.ended === undefined
  function toggle() {
    if (active) return session.current?.stop()
    session.current?.dispose()
    session.current = observeResources(client, minutes, (s) => {
      if (!s) session.current = undefined
      update(s)
      setUnavailable(!s)
    })
  }
  return (
    <section
      aria-label="Resource timeline"
      className="@container grid min-w-0 gap-2 [overflow-wrap:anywhere]"
    >
      <h3 className="text-title-small">CPU &amp; RAM timeline</h3>
      <div className="grid items-center gap-2 @min-[16rem]:grid-cols-2">
        <SelectField
          label="Duration"
          disabled={!!active}
          value={minutes}
          className="px-2"
          onChange={(e) => setMinutes(Number(e.target.value))}
        >
          {[1, 2, 3, 4, 5].map((n) => (
            <option key={n} value={n}>
              {n} min
            </option>
          ))}
        </SelectField>
        <PillButton className="px-2" onClick={toggle}>
          {active ? 'Stop' : sample ? 'Restart' : 'Start'}
        </PillButton>
      </div>
      <p className="text-body-small text-on-surface-variant">
        Received in this browser about every 10 seconds. Cleared on close or hide.
      </p>
      {unavailable && <p role="status">Timeline unavailable or cleared.</p>}
      {sample && <Timeline sample={sample} />}
    </section>
  )
}

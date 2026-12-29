import { useLayoutEffect, useRef, useState } from 'react'

import { type Observation, type PowerFlag, type PowerReading, readPower } from '@/entities/system'
import { InfoRow, PillButton, Progress, StatusChip, TonalSurface } from '@/shared/ui'

const messages = {
  idle: 'Check the UPS once. No live monitoring.',
  pending: 'Checking UPS…',
  cancelled: 'Check cancelled.',
  unknown: 'UPS state unknown.',
  stale: 'Reading out of date.',
  denied: 'UPS access denied.',
  unavailable: 'UPS data unavailable.',
  unsupported: 'UPS reporting unsupported.',
  timeout: 'UPS check timed out.',
  error: 'Could not read UPS data.',
  offline: 'Offline. Check again when connected.',
}
const indicators = {
  FSD: 'Forced shutdown signal',
  ALARM: 'UPS alarm',
  OVER: 'Overload',
  HB: 'High battery',
  CAL: 'Calibrating',
  TRIM: 'Voltage trim',
  BOOST: 'Voltage boost',
  OFF: 'Output off',
  BYPASS: 'Bypass active',
  LB: 'Low battery',
  RB: 'Replace battery',
  DISCHRG: 'Discharging',
  CHRG: 'Charging',
} satisfies Record<Exclude<PowerFlag, 'OL' | 'OB'>, string>
function estimate(seconds: number) {
  if (seconds < 60) return seconds + ' s'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return minutes + ' min'
  return Math.floor(minutes / 60) + ' h ' + (minutes % 60) + ' min'
}
function Reading({ value }: { value: Observation }) {
  const { flags, chargePercent, runtimeSeconds, observedAt } = value
  const battery = flags.includes('OB')
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-title-medium font-semibold">
          {battery ? 'On battery' : flags.includes('OL') ? 'Mains input' : 'Input unknown'}
        </span>
        {(Object.keys(indicators) as Array<keyof typeof indicators>)
          .filter((f) => flags.includes(f))
          .map((f) => (
            <StatusChip
              key={f}
              className="max-[360px]:gap-1 max-[360px]:px-2"
              tone={
                f === 'CHRG'
                  ? 'info'
                  : f === 'FSD' || f === 'ALARM' || f === 'OFF' || f === 'OVER'
                    ? 'error'
                    : 'warning'
              }
            >
              {indicators[f]}
            </StatusChip>
          ))}
      </div>
      {value.status === 'observed' && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] items-start gap-3">
          <div>
            <p className="text-body-small text-on-surface-variant">Battery charge</p>
            {chargePercent === undefined ? (
              <p>Unknown</p>
            ) : (
              <>
                <p className="mb-1 text-title-large font-semibold tabular-nums">{chargePercent}%</p>
                <Progress value={chargePercent} label="Battery charge" />
              </>
            )}
          </div>
          <div>
            <p className="text-body-small text-on-surface-variant">Estimated runtime</p>
            {runtimeSeconds === undefined ? (
              <p>Unknown</p>
            ) : (
              <p className="text-title-large font-semibold tabular-nums">
                {estimate(runtimeSeconds)}
              </p>
            )}
          </div>
        </div>
      )}
      <dl>
        <InfoRow
          label="Observed"
          value={
            <time dateTime={observedAt}>
              {observedAt.slice(0, 10)} {observedAt.slice(11, 19)} UTC
            </time>
          }
        />
      </dl>
    </>
  )
}
type State = PowerReading | { status: 'idle' | 'pending' | 'cancelled' | 'offline' }
export function PowerEvidence() {
  const [state, set] = useState<State>({ status: 'idle' })
  const job = useRef<AbortController | null>(null)
  function stop() {
    job.current?.abort()
    job.current = null
  }
  useLayoutEffect(() => {
    function offline() {
      stop()
      set({ status: 'offline' })
    }
    window.addEventListener('offline', offline)
    return () => {
      window.removeEventListener('offline', offline)
      stop()
    }
  }, [])
  function check() {
    if (job.current) {
      stop()
      set({ status: 'cancelled' })
      return
    }
    if (!navigator.onLine) {
      set({ status: 'offline' })
      return
    }
    const controller = new AbortController()
    job.current = controller
    set({ status: 'pending' })
    void readPower(controller.signal).then((next) => {
      if (job.current !== controller) return
      job.current = null
      set(next)
    })
  }
  return (
    <TonalSurface
      role="region"
      aria-label="Backup power"
      className="space-y-3 bg-surface-container-high wrap-anywhere max-[360px]:-mx-2 max-[360px]:p-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-title-medium font-semibold">Backup power</h3>
        <PillButton tone="tonal" onClick={check}>
          {state.status === 'pending' ? 'Cancel' : 'Check UPS'}
        </PillButton>
      </div>
      <div role="status" aria-atomic="true" className="space-y-2">
        {'flags' in state ? (
          <Reading value={state} />
        ) : (
          <p className="text-body-small text-on-surface-variant">{messages[state.status]}</p>
        )}
      </div>
    </TonalSurface>
  )
}

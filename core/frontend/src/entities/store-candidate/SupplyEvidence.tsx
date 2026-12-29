import { useLayoutEffect, useRef, useState } from 'react'

import { InfoRow, PillButton, SelectField, StatusChip, TonalSurface } from '@/shared/ui'

import { type Image, readSummary, services, subject, type Summary } from './supply'

function timestamp(value: string) {
  return (
    <time dateTime={value}>
      {value.slice(0, 10)}
      <wbr />
      {value.slice(10)}
    </time>
  )
}

function Counts({ status, report: r }: Exclude<Summary, string>) {
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <StatusChip tone="info">SBOM linked</StatusChip>
        {status === 'stale' && <StatusChip tone="warning">Historical counts</StatusChip>}
        {r.incomplete && <StatusChip tone="warning">Incomplete coverage</StatusChip>}
      </div>
      <dl className="flex flex-wrap gap-2">
        {(
          [
            ['Packages', r.packageCount],
            ['Critical', r.severity.critical],
            ['High', r.severity.high],
          ] as const
        ).map(([label, n]) => (
          <div
            key={label}
            className="min-w-0 flex-[1_0_min(100%,6rem)] rounded-shape-row bg-surface-container-low p-2"
          >
            <dt className="text-on-surface-variant">{label}</dt>
            <dd className="text-title-large font-semibold tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
      <p>
        Matches {r.matchCount} · Fix known for {r.fix.fixed}
      </p>
      <p>Database built {r.databaseBuiltAt.slice(0, 10)} UTC</p>
      <p className="text-on-surface-variant">
        {r.matchCount === 0
          ? 'Zero matches do not establish safety.'
          : 'Matches can repeat across packages.'}{' '}
        Publisher unverified. Installation blocked.
      </p>
      <details>
        <summary className="cursor-pointer py-2 text-label-large text-primary">
          All counts and dates
        </summary>
        <dl>
          <InfoRow
            label="Severity"
            value={`Medium ${r.severity.medium} · Low ${r.severity.low} · Negligible ${r.severity.negligible} · Unknown ${r.severity.unknown}`}
          />
          <InfoRow
            label="Fix status"
            value={`Not fixed ${r.fix.notFixed} · Won’t fix ${r.fix.wontFix} · Unknown ${r.fix.unknown}`}
          />
          <InfoRow label="Observed" value={timestamp(r.observedAt)} mono />
          <InfoRow label="Database built" value={timestamp(r.databaseBuiltAt)} mono />
        </dl>
      </details>
    </>
  )
}

const serviceNames = { webserver: 'Paperless-ngx', db: 'PostgreSQL', broker: 'Valkey' }
const messages = {
  unavailable: 'Report unavailable. No counts confirmed.',
  unknown: 'SBOM linked. Report counts unknown.',
  unlinked: 'No linked report. Counts unknown.',
  loading: 'Reading local summary…',
}
export function SupplyEvidence({ image, onDenied }: { image: Image; onDenied: () => void }) {
  const [selected, select] = useState<keyof typeof services>('webserver')
  const [summary, set] = useState<Exclude<Summary, 'denied'> | 'loading' | null>(null)
  const job = useRef<AbortController | null>(null)
  const target = subject(image, selected)
  function cancel() {
    job.current?.abort()
    job.current = null
  }
  // Parent replaces the evidence slot on release, refresh or session changes.
  useLayoutEffect(() => cancel, [])
  function load() {
    if (job.current) {
      cancel()
      set(null)
      return
    }
    const controller = new AbortController()
    job.current = controller
    set('loading')
    void readSummary(target, controller.signal)
      .catch(() => 'unavailable' as const)
      .then((next) => {
        if (controller.signal.aborted) return
        job.current = null
        if (next === 'denied') onDenied()
        else set(next)
      })
  }
  return (
    <TonalSurface
      role="region"
      aria-label="Components and known risks"
      className="space-y-2 bg-surface-container-high p-3 max-[360px]:-mx-2 max-[360px]:p-1"
    >
      <h3 className="text-title-medium font-semibold">Components and known risks</h3>
      {image.app === 'paperless' && (
        <SelectField
          label="Service image"

          value={selected}
          onChange={(e) => {
            cancel()
            set(null)
            select(e.target.value as keyof typeof services)
          }}
        >
          {Object.entries(services).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </SelectField>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {image.app === 'paperless' ? serviceNames[selected] + ' · ' : ''}
          {target.platform}
        </span>
        <PillButton onClick={load}>
          {summary === 'loading' ? 'Cancel' : summary ? 'Refresh report' : 'View report'}
        </PillButton>
      </div>
      <div aria-live="polite" className="space-y-2">
        {typeof summary === 'string' ? (
          <p>{messages[summary]}</p>
        ) : (
          summary && <Counts {...summary} />
        )}
      </div>
    </TonalSurface>
  )
}

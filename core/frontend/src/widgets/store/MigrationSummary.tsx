import { StatusChip, TonalSurface } from '@/shared/ui'

import { MAX_INVENTORY_APPS } from './migrationReview'

export function MigrationSummary({
  count,
  confirmed,
  installedCount,
  missing,
  unresolved,
  matches,
  catalogConfirmed,
}: {
  count: number
  confirmed: boolean
  installedCount: number
  missing: number
  unresolved: number
  matches: number
  catalogConfirmed: boolean
}) {
  return (
    <TonalSurface role="status" className="space-y-2">
      <p className="text-title-medium font-semibold">
        {count} {count === 1 ? 'application' : 'applications'} listed
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <StatusChip tone={confirmed ? 'neutral' : 'warning'}>
          {confirmed
            ? `${installedCount} installed · ${missing} not installed${count > installedCount + missing ? ' · ' + (count - installedCount - missing) + ' ambiguous' : ''}`
            : 'Installed status is not confirmed. No apps are counted as missing.'}
        </StatusChip>
        {count > 0 && (
          <StatusChip tone={unresolved ? 'warning' : 'info'}>
            {unresolved} with differences or unknowns
          </StatusChip>
        )}{' '}
        {count > 0 && (
          <StatusChip tone={catalogConfirmed ? 'neutral' : 'warning'}>
            {catalogConfirmed
              ? 'Exact catalog version matches: ' + matches
              : 'Catalog comparison unavailable'}
          </StatusChip>
        )}
      </div>
      {count === MAX_INVENTORY_APPS && (
        <p className="text-body-small text-on-surface-variant">
          This file reaches the {MAX_INVENTORY_APPS}-application limit. It could list every
          application or omit some. Check the old server for any other apps you need.
        </p>
      )}
      <p className="text-body-small text-on-surface-variant">
        Version labels alone cannot prove identity or justify changing versions. Verify publisher
        and access. Package presence does not confirm compatibility, readiness or data restoration.
      </p>
    </TonalSurface>
  )
}

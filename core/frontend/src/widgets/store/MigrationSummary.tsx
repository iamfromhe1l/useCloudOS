import { TonalSurface } from '@/shared/ui'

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
      <p className="text-body-medium">
        {confirmed
          ? `${installedCount} installed · ${missing} not installed${count > installedCount + missing ? ' · ' + (count - installedCount - missing) + ' ambiguous' : ''}`
          : 'Installed status is not confirmed. No apps are counted as missing.'}
      </p>
      {count > 0 && (
        <p className="text-body-medium">
          {unresolved} with differences or unknowns ·{' '}
          {catalogConfirmed
            ? 'Exact catalog version matches: ' + matches
            : 'Catalog comparison unavailable'}
        </p>
      )}
      {count === MAX_INVENTORY_APPS && (
        <p className="text-body-small text-on-surface-variant">
          This file reaches the {MAX_INVENTORY_APPS}-application limit. It could list every
          application or omit some. Check the old server for any other apps you need.
        </p>
      )}
      <p className="text-body-small text-on-surface-variant">
        Compare both versions against the inventory. Check publisher and access in Store. Matching
        labels do not verify package identity. A different version is not an instruction to update
        or downgrade. Package presence does not confirm compatibility, service readiness or data
        restoration.
      </p>
    </TonalSurface>
  )
}

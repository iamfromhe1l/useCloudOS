import { useState } from 'react'

import type { InstalledApplication } from '@/entities/application'
import { PillButton, StatusChip } from '@/shared/ui'

import type { MigrationApp } from './migrationInventory'
import { recoveryEvidence } from './recoveryEvidence'

export function RecoveryInventory({
  apps,
  registry,
}: {
  apps: MigrationApp[]
  registry?: InstalledApplication[]
}) {
  const [filter, setFilter] = useState('All')
  const rows = registry ? recoveryEvidence(apps, registry) : undefined
  const groups = [
    { label: 'All', matches: () => true },
    { label: 'App data', matches: (index: number) => rows?.[index]?.data === 'App data declared' },
    { label: 'Shared', matches: (index: number) => rows?.[index]?.shared },
    {
      label: 'Unknown',
      matches: (index: number) =>
        rows?.[index]?.data === 'Declaration unknown' ||
        rows?.[index]?.runtime === 'Runtime unknown',
    },
  ]
  const selected = groups.find((group) => group.label === filter)!
  const visible = apps
    .map((app, i) => ({ app, record: rows?.[i] }))
    .filter((_, i) => !rows || selected.matches(i))
  return (
    <section aria-label="Storage declarations" className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-title-medium">Storage declarations</h4>
        <StatusChip tone="warning">Backup unverified</StatusChip>
      </div>
      <p className="text-body-small text-on-surface-variant">
        Requests only. A declaration does not prove data exists or was copied.
      </p>
      <div className="flex flex-wrap gap-1" role="group" aria-label="Filter declarations">
        {groups.map(({ label, matches }) => (
          <PillButton
            key={label}
            tone="quiet"
            className="aria-pressed:bg-secondary-container aria-pressed:text-on-secondary-container"
            aria-pressed={!!rows && label === filter}
            aria-disabled={!rows}
            onClick={() => {
              if (rows) setFilter(label)
            }}
          >
            {label}
            {rows ? ' · ' + apps.filter((_, i) => matches(i)).length : ''}
          </PillButton>
        ))}
      </div>
      <p role="status" className="text-body-small text-on-surface-variant">
        {rows
          ? visible.length
            ? 'Showing ' +
              visible.length +
              ' of ' +
              apps.length +
              ' · Download includes all listed apps.'
            : 'No matches. Choose All to review the list.'
          : 'Last known inventory · Storage details unavailable.'}
      </p>
      <ul
        aria-label="Installed applications for migration"
        className="divide-y divide-outline-variant"
      >
        {visible.map(({ app, record }) => (
          <li
            key={app.id}
            className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-3 [overflow-wrap:anywhere]"
          >
            <div className="min-w-0">
              <p className="text-title-small font-semibold">
                {app.name ?? 'Display name not included'}
              </p>
              <div className="flex flex-wrap gap-x-3 text-body-small text-on-surface-variant">
                <span>App ID: {app.id}</span>
                <span>Version: {app.version ?? 'Not included'}</span>
              </div>
            </div>
            {record && (
              <div className="flex min-w-0 flex-wrap items-center gap-2 text-body-small">
                <span>{record.runtime}</span>
                <StatusChip tone={record.data === 'App data declared' ? 'info' : 'neutral'}>
                  {record.data}
                </StatusChip>
                {record.shared && <StatusChip>Shared access requested</StatusChip>}
                {record.revoked && <StatusChip tone="error">Publisher revoked</StatusChip>}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

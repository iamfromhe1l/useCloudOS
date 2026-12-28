import type { RefCallback } from 'react'

import { PillButton, StatusChip } from '@/shared/ui'

import type { ChecklistRow } from './migrationChecklist'

const statusLabels: Record<ChecklistRow['local']['status'], string> = {
  ambiguous: 'Installed ID is ambiguous',
  unknown: 'Installed status unknown',
  missing: 'Not installed',
  same: 'Installed · same version',
  different: 'Installed · different version',
  unspecified: 'Installed · version comparison unavailable',
}

export function MigrationAppRow({
  row: { app, local, offer, steps },
  offered,
  catalogConfirmed,
  reviewRef,
  openPackage,
}: {
  row: ChecklistRow
  offered: boolean
  catalogConfirmed: boolean
  reviewRef: RefCallback<HTMLButtonElement>
  openPackage: () => void
}) {
  return (
    <div
      role="group"
      aria-label={app.name ?? app.id}
      className="grid min-w-0 gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
    >
      <div className="min-w-0 space-y-2 wrap-anywhere">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h3 className="text-title-medium font-semibold">{app.name ?? app.id}</h3>
          {app.name && app.name !== app.id && (
            <code className="text-body-small text-on-surface-variant">{app.id}</code>
          )}
        </div>
        <div className="grid [grid-template-columns:repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-1 text-body-small">
          <div className="rounded-2xl bg-surface-container-high p-2">
            <p className="text-label-large">Inventory version: {app.version ?? 'Not listed'}</p>
          </div>
          <div className="grid justify-items-start gap-1 rounded-2xl bg-surface-container-high p-2">
            {local.version && <p>Installed version: {local.version}</p>}
            <StatusChip tone={local.status === 'same' ? 'info' : 'warning'}>
              {statusLabels[local.status]}
            </StatusChip>
          </div>
          <div className="grid justify-items-start gap-1 rounded-2xl bg-surface-container-high p-2">
            {offer.version && <p>Catalog version: {offer.version}</p>}
            <StatusChip tone={offer.status === 'same' ? 'info' : 'warning'}>
              {catalogLabels[offer.status]}
            </StatusChip>
          </div>
        </div>
        {steps.length > 0 && (
          <ul
            aria-label="Next checks"
            className="flex flex-wrap gap-x-4 text-body-small text-on-surface-variant"
          >
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ul>
        )}
      </div>
      <div className="min-w-0">
        {offered && (
          <PillButton
            ref={reviewRef}
            tone="neutral"
            aria-label={'Review ' + (app.name ?? app.id) + ' in Store'}
            className="max-w-full wrap-anywhere whitespace-normal"
            aria-disabled={!catalogConfirmed || undefined}
            onClick={() => {
              if (catalogConfirmed) openPackage()
            }}
          >
            Review in Store
          </PillButton>
        )}
      </div>
    </div>
  )
}

const catalogLabels: typeof statusLabels = {
  unknown: 'Catalog availability unknown.',
  ambiguous: 'Catalog ID is ambiguous',
  missing: 'Not offered in the current catalog.',
  same: 'Catalog · same version',
  different: 'Catalog · different version',
  unspecified: 'Catalog · version comparison unavailable',
}

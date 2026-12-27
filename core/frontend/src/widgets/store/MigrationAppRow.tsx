import type { RefCallback } from 'react'

import { PillButton } from '@/shared/ui'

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
      <div className="min-w-0 space-y-1">
        <h3 className="text-title-medium font-semibold wrap-anywhere">{app.name ?? app.id}</h3>
        {app.name && <p className="text-body-small wrap-anywhere">{app.id}</p>}
        <p className="text-body-small wrap-anywhere">
          Inventory version: {app.version ?? 'Not listed'}
        </p>
        <p className="text-label-large">{statusLabels[local.status]}</p>
        {local.version && (
          <p className="text-body-small wrap-anywhere">Installed version: {local.version}</p>
        )}

        <p className="text-label-large">{catalogLabels[offer.status]}</p>
        {offer.version && (
          <p className="text-body-small wrap-anywhere">Catalog version: {offer.version}</p>
        )}
        {steps.length > 0 && (
          <ul
            aria-label="Next checks"
            className="list-disc ps-5 text-body-small text-on-surface-variant"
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
            className="max-w-full wrap-anywhere whitespace-normal"
            aria-disabled={!catalogConfirmed || undefined}
            onClick={() => {
              if (catalogConfirmed) openPackage()
            }}
          >
            Review {app.name ?? app.id} in Store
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

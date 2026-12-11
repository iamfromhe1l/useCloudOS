import type { RefCallback } from 'react'

import { type MigrationApp, portableInventoryVersion } from '@/shared/lib'
import { PillButton, TonalSurface } from '@/shared/ui'

import type { LocalStatus } from './migrationReview'

const statusLabels: Record<LocalStatus, string> = {
  unknown: 'Installed status unknown',
  missing: 'Not installed',
  same: 'Installed · same version',
  different: 'Installed · different version',
  unspecified: 'Installed · version comparison unavailable',
}

export function MigrationAppRow({
  app,
  status,
  localVersion,
  offered,
  catalogConfirmed,
  reviewRef,
  openPackage,
}: {
  app: MigrationApp
  status: LocalStatus
  localVersion: string | undefined
  offered: boolean
  catalogConfirmed: boolean
  reviewRef: RefCallback<HTMLButtonElement>
  openPackage: () => void
}) {
  return (
    <TonalSurface role="group" aria-label={app.name ?? app.id} className="space-y-2">
      <h3 className="text-title-medium font-semibold wrap-anywhere">{app.name ?? app.id}</h3>
      {app.name && <p className="text-body-small wrap-anywhere">{app.id}</p>}
      <p className="text-body-small wrap-anywhere">
        Inventory version: {app.version ?? 'Not listed'}
      </p>
      <p className="text-label-large">{statusLabels[status]}</p>
      {portableInventoryVersion(localVersion) && (
        <p className="text-body-small wrap-anywhere">Installed version: {localVersion}</p>
      )}
      {offered && (
        <PillButton
          ref={reviewRef}
          aria-disabled={!catalogConfirmed || undefined}
          onClick={() => {
            if (catalogConfirmed) openPackage()
          }}
        >
          Review {app.name ?? app.id} in Store
        </PillButton>
      )}
      {(!catalogConfirmed || !offered) && (
        <p className="text-body-small text-on-surface-variant">
          {catalogConfirmed
            ? 'Not offered in the current catalog.'
            : 'Catalog availability unknown.'}
        </p>
      )}
    </TonalSurface>
  )
}

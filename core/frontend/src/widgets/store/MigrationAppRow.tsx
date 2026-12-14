import type { RefCallback } from 'react'

import { type MigrationApp, portableInventoryVersion } from '@/shared/lib'
import { PillButton } from '@/shared/ui'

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
        <p className="text-label-large">{statusLabels[status]}</p>
        {portableInventoryVersion(localVersion) && (
          <p className="text-body-small wrap-anywhere">Installed version: {localVersion}</p>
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
        {(!catalogConfirmed || !offered) && (
          <p className="text-body-small text-on-surface-variant">
            {catalogConfirmed
              ? 'Not offered in the current catalog.'
              : 'Catalog availability unknown.'}
          </p>
        )}
      </div>
    </div>
  )
}

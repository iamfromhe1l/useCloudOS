import type { RefCallback } from 'react'

import { PillButton } from '@/shared/ui'

export function SetupPlanReviewRow({
  app,
  registryConfirmed,
  installed,
  catalogConfirmed,
  offered,
  reviewRef,
  onReview,
}: {
  app: { name: string; description: string }
  registryConfirmed: boolean
  installed: boolean
  catalogConfirmed: boolean
  offered: boolean
  reviewRef: RefCallback<HTMLButtonElement>
  onReview: () => void
}) {
  return (
    <div
      role="group"
      aria-label={app.name}
      className="grid min-w-0 gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
    >
      <div className="min-w-0 space-y-1">
        <h3 className="text-title-medium font-semibold">{app.name}</h3>
        <p className="text-body-small text-on-surface-variant">{app.description}</p>
        <p className="text-label-large">
          {!registryConfirmed
            ? 'Installed status unknown'
            : installed
              ? 'Installed'
              : 'Not installed'}
        </p>
      </div>
      <div className="min-w-0">
        {offered && (
          <PillButton
            ref={reviewRef}
            className="max-w-full wrap-anywhere whitespace-normal"
            aria-disabled={!catalogConfirmed || undefined}
            onClick={() => {
              if (catalogConfirmed) onReview()
            }}
          >
            Review {app.name} in Store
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

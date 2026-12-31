import type { RefCallback } from 'react'

import { PillButton } from '@/shared/ui'

import type { setupProgress } from './setup-progress'

export function SetupPlanReviewRow({
  app,
  registryConfirmed,
  step,
  retained,
  reviewRef,
  onReview,
  next,
  defer,
}: {
  app: { name: string }
  registryConfirmed: boolean
  step: ReturnType<ReturnType<typeof setupProgress>['step']>
  retained: boolean
  reviewRef: RefCallback<HTMLButtonElement>
  onReview: () => void
  next: boolean
  defer?: () => void
}) {
  const enabled = registryConfirmed && step.offered
  return (
    <div
      role="group"
      aria-label={app.name}
      className="grid min-w-0 gap-2 py-3 wrap-anywhere sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
    >
      <div className="min-w-0 space-y-1">
        {next && (
          <p className="text-label-large font-semibold text-primary">
            {step.action === 'install' ? 'Next · Review access' : 'Next · Review update'}
          </p>
        )}
        <h3 className="text-title-medium font-semibold">{app.name}</h3>
        <p className="text-label-large">
          {!registryConfirmed
            ? 'Installed status unknown'
            : step.installed
              ? 'Installed'
              : 'Not installed'}
        </p>
        <p className="text-body-small text-on-surface-variant">{step.note}</p>
        {step.warning && <p className="text-body-small text-error">{step.warning}</p>}
      </div>
      {(step.offered || retained) && (
        <div className="flex min-w-0 flex-wrap gap-1">
          <PillButton
            ref={reviewRef}
            tone={next ? 'primary' : 'tonal'}
            className="max-w-full wrap-anywhere whitespace-normal"
            aria-disabled={!enabled || undefined}
            onClick={() => {
              if (enabled) onReview()
            }}
          >
            Review {app.name} in Store
          </PillButton>
          {defer && (
            <PillButton tone="quiet" onClick={defer}>
              Do later
            </PillButton>
          )}
        </div>
      )}
    </div>
  )
}

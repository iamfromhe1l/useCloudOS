import { Dialog } from '@usecloud/ui/overlays'
import { type ReactNode, useLayoutEffect, useRef } from 'react'

import { ErrorState, OperationProgress, PillButton } from '@/shared/ui'

import type { describeUpdateFailure } from './update-outcome'

const failureTitles = {
  rejected: 'Update not applied',
  'rolled-back': 'Previous version restored',
  'recovery-required': 'Recovery required',
  stale: 'Package unavailable',
  unknown: 'Outcome unconfirmed',
}

export function PackageActions({
  children,
  busy,
  pending,
  updating,
  success,
  changed,
  failure,
  submit,
  reconcile,
}: {
  children: ReactNode
  busy: boolean
  pending: boolean
  updating: boolean
  success?: string
  changed: boolean
  failure?: ReturnType<typeof describeUpdateFailure>
  submit: () => void
  reconcile?: () => void
}) {
  const review = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    // Make the latest outcome readable even when confirmation was below the fold.
    if (review.current) review.current.scrollTop = 0
  }, [busy, failure, changed, success])
  return (
    <>
      <div
        ref={review}
        role="region"
        aria-label="Package review"
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Named scroll region requires keyboard access even when all actions are disabled.
        tabIndex={0}
        className="min-h-0 space-y-2 overflow-auto overscroll-contain rounded-shape-row p-1"
      >
        {busy && (
          <OperationProgress
            className="rounded-shape-row bg-surface-container-high p-3 text-body-medium"
            label={
              pending
                ? updating
                  ? 'Updating application…'
                  : 'Installing application…'
                : 'Checking the reviewed package…'
            }
          />
        )}
        {success && (
          <p
            role="status"
            className="rounded-shape-row bg-surface-container-high p-3 text-body-medium"
          >
            Update complete. Installed version {success}.
          </p>
        )}
        {changed && (
          <p
            role="status"
            className="rounded-shape-row bg-surface-container-high p-3 text-body-medium"
          >
            Review this package before confirming again.
          </p>
        )}
        {failure && <ErrorState title={failureTitles[failure.kind]} message={failure.message} />}
        {reconcile && failure?.kind === 'unknown' && (
          <p className="text-body-small">
            If Core has no record, ask an administrator to check the installed package and service
            before attempting another update.
          </p>
        )}
        {children}
        {!success && (!failure || failure.allowRetry || failure.kind === 'stale') && (
          <PillButton tone="primary" onClick={submit} disabled={busy}>
            {failure ? 'Review current package' : 'Confirm and grant requested permissions'}
          </PillButton>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-1">
        {reconcile && (
          <PillButton tone="primary" disabled={busy} onClick={reconcile}>
            Check update outcome
          </PillButton>
        )}
        <Dialog.Close asChild>
          <PillButton disabled={busy} tone="quiet">
            {success || failure ? 'Close' : 'Cancel'}
          </PillButton>
        </Dialog.Close>
      </div>
    </>
  )
}

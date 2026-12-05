import { Dialog } from '@usecloud/ui/overlays'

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
  busy,
  pending,
  updating,
  success,
  changed,
  failure,
  installError,
  submit,
  reconcile,
}: {
  busy: boolean
  pending: boolean
  updating: boolean
  success?: string
  changed: boolean
  failure?: ReturnType<typeof describeUpdateFailure>
  installError?: string
  submit: () => void
  reconcile?: () => void
}) {
  return (
    <>
      {busy && (
        <OperationProgress
          className="text-body-medium"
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
        <p role="status" className="text-body-medium">
          Update complete. Installed version {success}.
        </p>
      )}
      {changed && (
        <p role="status" className="text-body-medium">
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
      {installError && <ErrorState message={installError} />}
      <div className="flex flex-wrap gap-2">
        {!success && (!failure || failure.allowRetry || failure.kind === 'stale') && (
          <PillButton onClick={submit} disabled={busy}>
            {failure ? 'Review current package' : 'Confirm and grant requested permissions'}
          </PillButton>
        )}
        {reconcile && (
          <PillButton disabled={busy} onClick={reconcile}>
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

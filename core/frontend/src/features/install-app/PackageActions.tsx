import { Dialog } from '@usecloud/ui/overlays'

import { ErrorState, PillButton, Spinner } from '@/shared/ui'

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
}: {
  busy: boolean
  pending: boolean
  updating: boolean
  success?: string
  changed: boolean
  failure?: ReturnType<typeof describeUpdateFailure>
  installError?: string
  submit: () => void
}) {
  return (
    <>
      {busy && (
        <p role="status" className="flex items-center gap-2 text-body-medium">
          <Spinner />{' '}
          {pending
            ? updating
              ? 'Updating application…'
              : 'Installing application…'
            : 'Checking the reviewed package…'}
        </p>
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
      {installError && <ErrorState message={installError} />}
      <div className="flex flex-wrap gap-2">
        {!success && (!failure || failure.allowRetry || failure.kind === 'stale') && (
          <PillButton onClick={submit} disabled={busy}>
            {failure ? 'Review current package' : 'Confirm and grant requested permissions'}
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

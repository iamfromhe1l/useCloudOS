import { useCallback, useRef, useState } from 'react'

import {
  EmptyState,
  ErrorState,
  ExpressiveSurface,
  LoadingState,
  PillButton,
  TonalSurface,
} from '@/shared/ui'

export interface FamilyAccount {
  id: string
  name: string
  member: boolean
}
export type FamilyAccountsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; accounts: readonly FamilyAccount[] }

export interface FamilySettingsProps {
  state: FamilyAccountsState
  pending: boolean
  error?: string
  result?: FamilyAccount
  onRetry: () => void
  onEnroll: (accountId: string) => void
  onExclude: (accountId: string) => void
}

/** Controlled screen for confirmed Core account-list display and UI intents.
 * It does not determine the current actor or invoke account operations. */
export function FamilySettings({
  state,
  pending,
  error,
  result,
  onRetry,
  onEnroll,
  onExclude,
}: FamilySettingsProps) {
  const [intent, setIntent] = useState<FamilyAccount>()
  const accounts = state.status === 'ready' ? state.accounts : []
  const enrolled = accounts.filter((item) => item.member)
  const available = accounts.filter((item) => !item.member)
  const heading = useRef<HTMLHeadingElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const actions = useRef(new Map<string, HTMLButtonElement>())
  const account = intent && accounts.includes(intent) ? intent : undefined
  const refresh = () => {
    setIntent(undefined)
    heading.current?.focus()
    onRetry()
  }
  // Ref cleanup runs before removal, while the focused control is still identifiable.
  const confirmationActions = useCallback((node: HTMLDivElement | null) => {
    if (!node) return
    // Pair focus with each attachment, including StrictMode ref reattachment.
    cancel.current?.focus()
    return () => {
      if (node.contains(node.ownerDocument.activeElement)) heading.current?.focus()
    }
  }, [])
  const close = () => {
    setIntent(undefined)
    if (intent) (actions.current.get(intent.id) ?? heading.current)?.focus()
  }
  const confirm = () => {
    if (!account || pending) return
    if (account.member) onExclude(account.id)
    else onEnroll(account.id)
    setIntent(undefined)
    heading.current?.focus()
  }
  return (
    <section aria-label="Family settings" className="mx-auto max-w-4xl min-w-0 space-y-4">
      <header>
        <h2 ref={heading} tabIndex={-1} className="text-title-large font-semibold">
          Family
        </h2>
        <p className="mt-1 text-body-medium text-on-surface-variant">
          Choose the existing accounts that belong to this household. Enrollment does not share
          anyone's folders. Folder owners decide separately who can view or edit them.
        </p>
      </header>
      {result && !pending && state.status === 'ready' && (
        <TonalSurface role="status" className="space-y-1 text-body-medium wrap-anywhere">
          <p className="font-semibold">
            <bdi>{result.name}</bdi>
            {result.member ? ' is now a family member.' : ' is no longer a family member.'}
          </p>
          <p>
            {result.member
              ? 'Folder owners must share folders separately in Files. Previous grants do not return.'
              : 'Personal documents are kept. Old folder grants in either direction will not return on re-enrollment.'}
          </p>
        </TonalSurface>
      )}
      <TonalSurface className="space-y-2 text-body-small">
        <p>
          Excluding someone ends their family access; it does not delete their account or documents.
        </p>
        <p>
          Re-enrolling the same existing account is intended to make its own personal files
          available again. Previous shared-folder grants must be given again. A new account does not
          inherit old personal files. This screen cannot verify document access or Backup.
        </p>
      </TonalSurface>
      {pending && <LoadingState message="Waiting for membership confirmation…" />}
      {error && state.status === 'ready' && (
        <ErrorState
          title="Membership change not confirmed"
          message={error}
          action={
            <PillButton disabled={pending} onClick={refresh}>
              Refresh list
            </PillButton>
          }
        />
      )}
      {state.status === 'loading' ? (
        <LoadingState message="Reading eligible accounts…" />
      ) : state.status === 'error' ? (
        <ErrorState
          title={error ? 'Membership change not confirmed' : 'Family information unavailable'}
          message={state.message}
          action={<PillButton onClick={refresh}>Retry</PillButton>}
        />
      ) : state.accounts.length === 0 ? (
        <>
          <EmptyState
            title="No eligible accounts listed"
            message="No accounts are shown in the confirmed response."
          />
          {!error && (
            <PillButton tone="quiet" disabled={pending} onClick={refresh}>
              Refresh list
            </PillButton>
          )}
        </>
      ) : (
        <>
          <ExpressiveSurface shape="callout" tone="tertiary" className="p-4">
            <p className="text-body-medium">
              <strong className="text-headline-large">
                {enrolled.length} of {accounts.length}
              </strong>{' '}
              listed accounts in the family
            </p>
          </ExpressiveSurface>
          {[
            { label: 'Current members', rows: enrolled },
            { label: 'Accounts outside the family', rows: available },
          ].map(({ label, rows }) => (
            <section key={label} aria-label={label} className="space-y-2">
              <h3 className="text-title-medium font-semibold">
                {label} ({rows.length})
              </h3>
              {rows.length > 0 && (
                <ul aria-label={label} className="grid gap-1">
                  {rows.map((item) => (
                    <li key={item.id}>
                      <TonalSurface className="flex flex-wrap items-center gap-3 rounded-shape-panel-inner">
                        <div className="min-w-0 flex-1 basis-40">
                          <p className="text-label-large wrap-anywhere">{item.name}</p>
                          <p className="text-body-small text-on-surface-variant">
                            {item.member ? 'Family member' : 'Not enrolled'}
                          </p>
                        </div>
                        <PillButton
                          ref={(element) => {
                            if (element) actions.current.set(item.id, element)
                            else actions.current.delete(item.id)
                          }}
                          disabled={pending}
                          aria-label={(item.member ? 'Exclude ' : 'Enroll ') + item.name}
                          onClick={() => setIntent(item)}
                        >
                          {item.member ? 'Exclude' : 'Enroll'}
                        </PillButton>
                      </TonalSurface>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
          {!error && !account && (
            <PillButton tone="quiet" disabled={pending} onClick={refresh}>
              Refresh list
            </PillButton>
          )}
        </>
      )}
      {account && (
        <TonalSurface
          className="space-y-3"
          role="group"
          aria-label="Confirm family membership change"
        >
          <h3 className="text-title-medium wrap-anywhere">
            {account.member ? 'Exclude ' : 'Enroll '}
            {account.name}?
          </h3>
          <p className="text-body-small">
            {account.member
              ? 'Their family access will end if the change is confirmed. Their account and documents are not deleted. Re-enrollment will not restore folders shared by or with this account.'
              : 'This adds the account to the household. It does not grant access to other people’s folders or restore previous grants.'}
          </p>
          <div ref={confirmationActions} className="flex flex-wrap gap-2">
            <PillButton ref={cancel} onClick={close}>
              Cancel
            </PillButton>
            <PillButton
              tone={account.member ? 'danger' : 'primary'}
              disabled={pending}
              onClick={confirm}
            >
              {account.member ? 'Confirm exclusion' : 'Confirm enrollment'}
            </PillButton>
          </div>
        </TonalSurface>
      )}
    </section>
  )
}

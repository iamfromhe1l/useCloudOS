import { EmptyState, ErrorState, LoadingState, PillButton, TonalSurface } from '@usecloud/ui'
import { SegmentedControl } from '@usecloud/ui/selection'
import { useEffect, useId, useRef, useState } from 'react'

import type { FamilyFolderView, SharedAccess } from './types'

const accessChoices = [
  { value: 'view', label: 'View' },
  { value: 'edit', label: 'Edit' },
] as const

export function FamilySharingPanel({
  folderName,
  state,
  busy,
  error,
  success,
  onRetry,
  onSave,
  onRevoke,
}: {
  folderName: string
  state: NonNullable<FamilyFolderView['sharing']>
  busy: boolean
  error?: string
  success?: string
  onRetry: () => void
  onSave: (memberId: string, access: SharedAccess) => void
  onRevoke: (memberId: string) => void
}) {
  const question = useId()
  const target = useId()
  const [member, setMember] = useState('')
  const [access, setAccess] = useState<SharedAccess>('view')
  const [remove, setRemove] = useState<string | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const chooser = useRef<HTMLSelectElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (remove) cancel.current?.focus()
  }, [remove])
  const { members, shares, inactiveCount } =
    state.status === 'ready' ? state.value : { members: [], shares: [], inactiveCount: 0 }
  const blocked = busy || Boolean(error)
  const selectedMember = members.find((candidate) => candidate.id === member)
  const removal = shares.find(
    (share) => share.id === remove && members.some((person) => person.id === share.id),
  )
  return (
    <section aria-label="Folder sharing" className="min-w-0 space-y-4">
      <h3 ref={heading} tabIndex={-1} className="text-title-medium font-semibold">
        Share this folder
      </h3>
      {error && (
        <ErrorState
          title="Sharing change not confirmed"
          message={error}
          action={<PillButton onClick={onRetry}>Refresh sharing information</PillButton>}
        />
      )}
      <p aria-live="polite" className={success ? 'wrap-anywhere' : 'sr-only'}>
        {state.status === 'ready' && success && (
          <>
            <bdi>{folderName}</bdi> — <span>{success}</span>
          </>
        )}
      </p>
      {state.status === 'loading' && <LoadingState message="Reading sharing information…" />}
      {state.status === 'error' && (
        <ErrorState
          title="Sharing information unavailable"
          message={state.message}
          action={!error && <PillButton onClick={onRetry}>Retry</PillButton>}
        />
      )}
      {state.status === 'ready' && (
        <>
          <p className="text-body-small text-on-surface-variant">
            Only people you explicitly choose can access this folder. No public links. View means
            downloading attachments; Edit also includes adding new files and creating folders. No
            overwrite or permanent deletion is available here. Recipients cannot share onward.
          </p>
          {!!inactiveCount && (
            <p className="text-body-small text-on-surface-variant">
              Previously inactive sharing entries: {inactiveCount}. They are not current access.
            </p>
          )}
          {busy && <LoadingState message="Waiting for sharing confirmation…" />}
          {shares.length === 0 ? (
            <EmptyState
              title="No members selected"
              message="No sharing entries are shown in the confirmed list."
            />
          ) : (
            <ul aria-label="People with access" className="space-y-2">
              {shares.map((share) => (
                <li key={share.id}>
                  <TonalSurface className="space-y-2">
                    <p className="text-label-large wrap-anywhere">{share.name}</p>
                    <p className="text-body-small text-on-surface-variant">
                      {share.access === 'view' ? 'Can view' : 'Can edit'}
                    </p>
                    {!members.some((person) => person.id === share.id) && (
                      <p className="text-body-small text-on-surface-variant">
                        Member details are not confirmed. Refresh the sharing list before changing
                        access.
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <PillButton
                        aria-label={'Change access for ' + share.name}
                        disabled={blocked || !members.some((person) => person.id === share.id)}
                        onClick={() => {
                          setMember(share.id)
                          setAccess(share.access)
                          setRemove(null)
                          chooser.current?.focus()
                        }}
                      >
                        Change access
                      </PillButton>
                      <PillButton
                        tone="quiet"
                        aria-label={'Remove access for ' + share.name}
                        disabled={blocked || !members.some((person) => person.id === share.id)}
                        onClick={() => {
                          setRemove(share.id)
                        }}
                      >
                        Remove access
                      </PillButton>
                    </div>
                  </TonalSurface>
                </li>
              ))}
            </ul>
          )}
          {removal && (
            <TonalSurface className="space-y-2">
              <h4 id={question} className="text-title-medium wrap-anywhere">
                Remove access for <bdi>{removal.name}</bdi> from <bdi>{folderName}</bdi>?
              </h4>
              <p className="text-body-small">
                Access to this folder will be removed if the change is confirmed. Files are not
                deleted.
              </p>
              <div className="flex flex-wrap gap-2">
                <PillButton
                  ref={cancel}
                  aria-describedby={question}
                  disabled={blocked}
                  onClick={() => {
                    setRemove(null)
                    heading.current?.focus()
                  }}
                >
                  Cancel
                </PillButton>
                <PillButton
                  tone="danger"
                  aria-describedby={question}
                  disabled={blocked}
                  onClick={() => {
                    onRevoke(removal.id)
                    setRemove(null)
                    heading.current?.focus()
                  }}
                >
                  Confirm removal
                </PillButton>
              </div>
            </TonalSurface>
          )}
          <TonalSurface className="space-y-3">
            <h4 className="text-title-medium">Choose a person</h4>
            <p id={target} className="text-body-small wrap-anywhere">
              Folder: <bdi>{folderName}</bdi>
            </p>
            <label className="block space-y-1 text-label-large">
              <span>Existing member</span>
              <select
                ref={chooser}
                className="block min-h-11 w-full min-w-0 rounded-shape-medium border border-outline-variant bg-surface p-2 text-on-surface"
                value={member}
                disabled={blocked}
                onChange={(event) => {
                  setMember(event.target.value)
                  setAccess(
                    shares.find((share) => share.id === event.target.value)?.access ?? 'view',
                  )
                }}
              >
                <option value="">Choose a member</option>
                {members.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.name}
                  </option>
                ))}
              </select>
            </label>
            <SegmentedControl
              label="Access level"
              options={accessChoices}
              value={access}
              disabled={blocked}
              onChange={setAccess}
            />
            <PillButton
              aria-describedby={target}
              disabled={blocked || !selectedMember}
              onClick={() => {
                if (selectedMember) {
                  onSave(selectedMember.id, access)
                  heading.current?.focus()
                }
              }}
            >
              Save choice
            </PillButton>
          </TonalSurface>
        </>
      )}
    </section>
  )
}

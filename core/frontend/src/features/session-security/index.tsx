import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertDialog } from '@usecloud/ui/overlays'
import { useEffect, useState } from 'react'

import { request } from '@/shared/api'
import { useConfirmedRead } from '@/shared/lib'
import { ErrorState, ExpressiveSurface, LoadingState, PillButton } from '@/shared/ui'

import { readSessions, withinLimits } from './session-list'
import { SessionListView } from './SessionListView'

const others = '/api/v1/sessions?others=1'
export function SessionSecurity() {
  const client = useQueryClient()
  // Observe the identity already owned by the connection gate.
  const session = useQuery({
    queryKey: ['session'],
    queryFn: () => request<{ id: string; role: string }>('/api/v1/session'),
    enabled: false,
  })
  const account =
    session.isSuccess && session.fetchStatus === 'idle' && session.data?.id && session.data.role
      ? session.data
      : undefined
  const key = ['sessions', session.data?.id, session.data?.role] as const
  const sessions = useQuery({
    queryKey: key,
    enabled: !!account,
    refetchOnMount: 'always',
    retry: false,
    queryFn: async ({ signal }) =>
      readSessions(await request<unknown>('/api/v1/sessions', { signal, cache: 'no-store' })),
  })
  const confirmed = useConfirmedRead(sessions)
  const [review, setReview] = useState<{
    version: number
    checked: number
    account: NonNullable<typeof account>
  }>()
  // Release the focus trap before the connection gate asks the user to reconnect.
  useEffect(() => {
    if (!review) return
    const cancel = () => setReview(undefined)
    window.addEventListener('offline', cancel)
    return () => window.removeEventListener('offline', cancel)
  }, [review])
  const version = client.getQueryState(key)?.dataUpdateCount
  const mutation = useMutation({
    mutationFn: (path: typeof others | '/api/v1/logout') =>
      request<void>(path, { method: path === others ? 'DELETE' : 'POST' }),
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: ['sessions'] })
      await client.invalidateQueries({ queryKey: ['session'] })
    },
  })
  const list = confirmed && account && !mutation.isPending ? sessions.data : undefined
  const canReview =
    !!list?.current &&
    !list.partial &&
    list.others.length > 0 &&
    withinLimits(list.current, list.checked)
  const canConfirm =
    canReview &&
    !!review &&
    review.account === account &&
    review.version === version &&
    review.checked === list.checked
  function confirmOthers() {
    const snapshot = client.getQueryState(key)
    const identity = client.getQueryState(['session'])
    if (
      navigator.onLine &&
      canConfirm &&
      snapshot?.status === 'success' &&
      snapshot.fetchStatus === 'idle' &&
      snapshot.dataUpdateCount === review.version &&
      identity?.status === 'success' &&
      identity.fetchStatus === 'idle' &&
      identity.data === account
    )
      mutation.mutate(others)
  }
  return (
    <section aria-label="Account security" className="space-y-3">
      <h2 className="text-title-large">Account security</h2>
      <ExpressiveSurface
        shape="callout"
        tone="secondary"
        className="flex flex-wrap items-center justify-between gap-3 p-4"
      >
        <div className="grid gap-1 text-label-large">
          {account && (account.role === 'admin' || account.role === 'user') && (
            <strong className="text-title-large">
              {account.role === 'admin' ? 'Administrator' : 'User'}
            </strong>
          )}
          <span className="text-body-medium">Expires after 24 h</span>
          <span className="text-body-medium">Or after 12 h idle</span>
        </div>
        <PillButton
          tone="neutral"
          aria-disabled={!account || sessions.isFetching || mutation.isPending || undefined}
          onClick={() => {
            if (account && !sessions.isFetching && !mutation.isPending) {
              mutation.reset()
              void sessions.refetch()
            }
          }}
        >
          Refresh sessions
        </PillButton>
      </ExpressiveSurface>
      <p className="text-body-small text-on-surface-variant">
        Device time at last check. Last seen can lag by five minutes.
      </p>
      {list ? (
        <SessionListView list={list} />
      ) : sessions.isError || session.isError ? (
        <ErrorState message="Session list unavailable." />
      ) : sessions.isFetching || session.isFetching || mutation.isPending ? (
        <LoadingState message="Checking sessions…" />
      ) : (
        <p>Session information is not confirmed.</p>
      )}
      <p className="text-body-small text-on-surface-variant">
        Only listed sessions are shown. A missing entry does not explain whether it expired or was
        signed out.
      </p>
      <div className="flex flex-wrap gap-2">
        <AlertDialog.Root
          open={!!review}
          onOpenChange={(open) =>
            setReview(
              open && canReview && account && version !== undefined
                ? { version, checked: list.checked, account }
                : undefined,
            )
          }
        >
          <AlertDialog.Trigger asChild>
            <PillButton aria-disabled={!canReview || undefined}>Sign out other sessions</PillButton>
          </AlertDialog.Trigger>
          <AlertDialog.Portal>
            <AlertDialog.Overlay className="fixed inset-0 z-40 bg-scrim/60" />
            <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 max-h-[80dvh] w-[min(90vw,480px)] -translate-x-1/2 -translate-y-1/2 space-y-4 overflow-auto rounded-shape-overlay border border-outline-variant bg-surface-container-high p-4 text-on-surface sm:p-6">
              <AlertDialog.Title className="text-title-large">
                Sign out other sessions?
              </AlertDialog.Title>
              <AlertDialog.Description>
                This keeps this browser signed in. All other sessions for your account will be
                signed out, including any not shown here.
              </AlertDialog.Description>
              {!canConfirm && (
                <p role="alert">The list changed or is unavailable. Cancel and check again.</p>
              )}
              <div className="flex flex-wrap gap-2">
                <AlertDialog.Cancel asChild>
                  <PillButton>Cancel</PillButton>
                </AlertDialog.Cancel>
                <AlertDialog.Action asChild>
                  <PillButton tone="danger" disabled={!canConfirm} onClick={confirmOthers}>
                    Confirm sign out
                  </PillButton>
                </AlertDialog.Action>
              </div>
            </AlertDialog.Content>
          </AlertDialog.Portal>
        </AlertDialog.Root>
        <PillButton
          tone="quiet"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate('/api/v1/logout')}
        >
          Sign out
        </PillButton>
      </div>
      {mutation.isError && (
        <ErrorState message="Sign-out could not be confirmed. Refresh sessions before trying again." />
      )}
      {mutation.isSuccess && mutation.variables === others && (
        <p role="status">The server accepted the request to sign out other sessions.</p>
      )}
    </section>
  )
}

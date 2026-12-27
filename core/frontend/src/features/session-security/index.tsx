import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertDialog } from '@usecloud/ui/overlays'
import { useState } from 'react'

import { request } from '@/shared/api'
import { useConfirmedRead } from '@/shared/lib'
import { ErrorState, LoadingState, PillButton } from '@/shared/ui'

import { readSessions, timing } from './session-list'
import { SessionListView } from './SessionListView'

const others = '/api/v1/sessions?others=1'
export function SessionSecurity() {
  const client = useQueryClient()
  // Observe the identity already owned by the connection gate.
  const session = useQuery<{ id: string; role: string }>({ queryKey: ['session'], enabled: false })
  const account =
    session.isSuccess && session.fetchStatus === 'idle' && session.data?.id && session.data.role
      ? session.data
      : undefined
  const sessions = useQuery({
    queryKey: ['sessions', account?.id, account?.role],
    enabled: !!account,
    retry: false,
    queryFn: async ({ signal }) =>
      readSessions(await request<unknown>('/api/v1/sessions', { signal, cache: 'no-store' })),
  })
  const confirmed = useConfirmedRead(sessions)
  const [review, setReview] = useState<typeof sessions.data>()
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
    timing(list.current, list.checked) === 'Within listed time limits'
  const canConfirm = canReview && review === list
  return (
    <section aria-label="Account security" className="space-y-3">
      <h2 className="text-title-large">Account security</h2>
      <p className="text-body-small">
        Sessions expire after 24 hours or 12 hours of inactivity. Times reflect the last check using
        this device’s clock. Last seen can lag by five minutes. Refresh to check again.
      </p>
      <PillButton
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
          onOpenChange={(open) => setReview(open && canReview ? list : undefined)}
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
                  <PillButton
                    tone="danger"
                    disabled={!canConfirm}
                    onClick={() => {
                      if (canConfirm) mutation.mutate(others)
                    }}
                  >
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

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

import { ApiError, request } from '@/shared/api'
import { Icon, LoadingState, PillButton } from '@/shared/ui'

type Session = { id: string; role: string }
const deadline = 15_000
function identity(user?: Session) {
  if (
    typeof user?.id === 'string' &&
    user.id.trim() &&
    typeof user.role === 'string' &&
    user.role.trim()
  )
    return JSON.stringify([user.id, user.role])
}
const dependent = {
  predicate: (q: { queryKey: readonly unknown[] }) => q.queryKey[0] !== 'session',
}

export function ConnectionGate({
  children,
  signIn,
}: {
  signIn: ReactNode
  children: (connected: boolean) => ReactNode
}) {
  const client = useQueryClient()
  const session = useQuery({
    queryKey: ['session'],
    queryFn: ({ signal }) =>
      request<Session>('/api/v1/session', {
        signal: AbortSignal.any([signal, AbortSignal.timeout(deadline)]),
      }),
    retry: false,
    refetchOnReconnect: false,
    refetchInterval: 60_000,
  })
  const { refetch } = session
  const signedOut = session.error instanceof ApiError && session.error.status === 401
  const subject = identity(session.data)
  const [previous, setPrevious] = useState<string>()
  const reset = Boolean(previous && subject && previous !== subject)
  useLayoutEffect(() => {
    if (signedOut) {
      client.removeQueries(dependent)
      client.getMutationCache().clear()
    } else if (session.isSuccess && subject) {
      if (!previous) setPrevious(subject)
    }
  }, [client, signedOut, session.isSuccess, subject, previous])
  useLayoutEffect(() => {
    if (!reset) return
    // Discard independent app runtimes and the former account's deep link too.
    client.clear()
    window.location.replace('/')
  }, [client, reset])

  const [state, setState] = useState<'offline' | 'checking' | 'failed' | 'ready'>(() =>
    navigator.onLine ? 'ready' : 'offline',
  )
  const dialog = useRef<HTMLDialogElement>(null)
  const attempt = useRef(0)
  const invalidateAttempt = useCallback(() => {
    attempt.current++
  }, [])
  const reconnect = useCallback(async () => {
    const current = ++attempt.current
    flushSync(() => setState('checking'))
    const timer = setTimeout(() => {
      if (current !== attempt.current) return
      attempt.current++
      void client.cancelQueries()
      setState('failed')
    }, deadline)
    try {
      const before = identity(client.getQueryData<Session>(['session']))
      const result = await refetch()
      if (current !== attempt.current) return
      if (result.isError) {
        setState(
          result.error instanceof ApiError && result.error.status === 401 ? 'ready' : 'failed',
        )
        return
      }
      const next = identity(result.data)
      if (!next) {
        setState('failed')
        return
      }
      // Keep the old document blocked until the session observer triggers a clean launch.
      if (before && before !== next) return
      await client.invalidateQueries(dependent)
      if (current === attempt.current) setState('ready')
    } finally {
      clearTimeout(timer)
    }
  }, [client, refetch])
  useEffect(() => {
    // Query reads can pause independently. Only a browser connectivity
    // transition should interrupt the whole shell and start revalidation.
    let online = navigator.onLine
    function syncConnection() {
      if (online === navigator.onLine) return
      online = navigator.onLine
      if (online) void reconnect()
      else {
        invalidateAttempt()
        flushSync(() => setState('offline'))
      }
    }
    window.addEventListener('offline', syncConnection)
    window.addEventListener('online', syncConnection)
    if (!online) setState('offline')
    return () => {
      invalidateAttempt()
      window.removeEventListener('offline', syncConnection)
      window.removeEventListener('online', syncConnection)
    }
  }, [invalidateAttempt, reconnect])
  const failed =
    state === 'failed' ||
    (state === 'ready' && !signedOut && (session.isError || (session.isSuccess && !subject)))
  const blocked = state !== 'ready' || failed
  useLayoutEffect(() => {
    const element = dialog.current
    if (!element) return
    if (!element.open) element.showModal()
    return () => element.close()
  }, [blocked])
  if (reset) return null
  return (
    <>
      {signedOut ? (
        signIn
      ) : subject ? (
        children(!blocked)
      ) : session.isPending ? (
        <LoadingState message="Connecting to useCloudOS..." />
      ) : null}
      {blocked && (
        <dialog
          ref={dialog}
          aria-labelledby="connection-title"
          onCancel={(event) => event.preventDefault()}
          className="fixed inset-0 m-auto w-[min(24rem,90vw)] max-w-[calc(100%-1rem)] rounded-shape-panel bg-surface-container px-[clamp(0.75rem,calc(15vw-0.75rem),1.5rem)] py-6 wrap-anywhere text-on-surface backdrop:bg-surface"
        >
          <Icon name="cloud" className="size-8" />
          <p id="connection-title" role="status" className="my-3 text-title-large">
            {failed
              ? 'Connection unavailable'
              : state === 'offline'
                ? 'You’re offline'
                : 'Checking your connection…'}
          </p>
          <p className="mb-4 text-body-medium">
            {failed
              ? 'Check your connection and try again.'
              : state === 'offline'
                ? 'Reconnect to your network. This screen will close after we check your connection.'
                : 'Waiting for your cloud to respond.'}
          </p>
          {failed && <PillButton onClick={reconnect}>Retry connection</PillButton>}
        </dialog>
      )}
    </>
  )
}

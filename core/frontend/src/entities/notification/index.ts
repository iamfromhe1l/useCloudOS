import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useId } from 'react'

import { ApiError, request } from '@/shared/api'

export const notificationKeys = { all: ['platform', 'notifications'] } as const
export interface Notification {
  id: number
  appId: string
  message: string
  createdAt: string
}

export function decodeNotifications(value: unknown) {
  const rows = (value as { notifications?: Notification[] } | null)?.notifications
  if (!Array.isArray(rows) || rows.length > 50) throw new Error('Invalid notification list')
  const seen = new Set<number>()
  for (const row of rows) {
    if (
      !Number.isSafeInteger(row?.id) ||
      row.id < 1 ||
      seen.has(row.id) ||
      typeof row.message !== 'string' ||
      !row.message ||
      typeof row.appId !== 'string' ||
      typeof row.createdAt !== 'string'
    ) {
      throw new Error('Invalid notification')
    }
    seen.add(row.id)
  }
  return rows
}

type Session = { id: string; role: string }
function subject(data?: Session) {
  if (
    typeof data?.id === 'string' &&
    data.id.trim() &&
    (data.role === 'admin' || data.role === 'user')
  )
    return JSON.stringify([data.id, data.role])
}

// ConnectionGate owns periodic checks. Never start a second session poll here.
export function useNotificationSession() {
  const session = useQuery({
    queryKey: ['session'],
    enabled: false,
    queryFn: ({ signal }) => request<Session>('/api/v1/session', { signal }),
  })
  return {
    actor: session.isSuccess ? subject(session.data) : undefined,
    pending: session.isPending || session.fetchStatus !== 'idle',
  }
}

type Inbox = { rows: Notification[] | null; knownEmpty?: boolean }

export function useNotifications(actor: string, pending: boolean) {
  const client = useQueryClient()
  const visit = useId()
  return useQuery<Inbox>({
    queryKey: [...notificationKeys.all, actor, visit],
    enabled: (query) => !pending && query.state.status !== 'error',
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({ signal, queryKey }) => {
      const options = {
        signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
        cache: 'no-store',
        redirect: 'error',
      } as const
      function confirmOwner() {
        const session = client.getQueryState<Session>(['session'])
        if (
          options.signal.aborted ||
          session?.status !== 'success' ||
          session.fetchStatus !== 'idle' ||
          subject(session.data) !== actor
        )
          throw new Error('Session unconfirmed')
      }
      async function verify() {
        confirmOwner()
        const current = await request<Session>('/api/v1/session', options)
        confirmOwner()
        if (subject(current) !== actor) throw new Error('Session unconfirmed')
      }
      // Replace cached rows on failure. Even an old empty state is private
      // unless both session checks succeeded and only the list was unavailable.
      try {
        // Let a discarded mount (including StrictMode replay) abort before any HTTP.
        await Promise.resolve()
        await verify()
        const response = await request<unknown>('/api/v1/notifications', options).catch((error) => {
          if (error instanceof ApiError && error.status === 503) return error
          throw error
        })
        await verify()
        if (response instanceof ApiError) {
          const prior = client.getQueryData<Inbox>(queryKey)
          return { rows: null, knownEmpty: prior?.rows?.length === 0 || prior?.knownEmpty }
        }
        return { rows: decodeNotifications(response) }
      } catch {
        return { rows: null }
      }
    },
  })
}

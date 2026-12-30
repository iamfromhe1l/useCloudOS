import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useId } from 'react'

import { request } from '@/shared/api'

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
      !row.message.trim() ||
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
    typeof data.role === 'string' &&
    data.role.trim()
  )
    return JSON.stringify([data.id, data.role])
}

// ConnectionGate owns session reads. Never start a second session poll here.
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

export function useNotifications(actor: string, pending: boolean) {
  const client = useQueryClient()
  const visit = useId()
  return useQuery<Notification[]>({
    queryKey: [...notificationKeys.all, actor, visit],
    enabled: (query) => !pending && query.state.status !== 'error',
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({ signal }) => {
      function confirm() {
        const session = client.getQueryState<Session>(['session'])
        if (
          signal.aborted ||
          session?.status !== 'success' ||
          session.fetchStatus !== 'idle' ||
          subject(session.data) !== actor
        )
          throw new Error('Session unconfirmed')
      }
      confirm()
      const response = await request<unknown>('/api/v1/notifications', {
        signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
        cache: 'no-store',
        redirect: 'error',
      })
      confirm()
      return decodeNotifications(response)
    },
  })
}

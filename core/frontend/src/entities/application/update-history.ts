import { useQuery } from '@tanstack/react-query'

import { request } from '@/shared/api'
import { useConfirmedRead } from '@/shared/lib'

export const updateHistoryKey = ['platform', 'update-history'] as const

export type UpdateResult = 'success' | 'rejected' | 'rolled_back' | 'recovery_required'

export function getUpdateHistory(id: string) {
  return request<{ entries: { occurredAt: string; result: UpdateResult }[] }>(
    '/api/v1/apps/' + encodeURIComponent(id) + '/update-history',
  )
}

export function useUpdateHistory(id: string, enabled: boolean) {
  const session = useQuery({
    queryKey: ['session'],
    queryFn: () => request<{ id: string; role: string }>('/api/v1/session'),
  })
  const account = session.data?.id
  const admin =
    useConfirmedRead(session) &&
    session.data?.role === 'admin' &&
    typeof account === 'string' &&
    account.trim().length > 0
  return {
    admin,
    history: useQuery({
      queryKey: [...updateHistoryKey, id, admin ? account : null],
      queryFn: () => getUpdateHistory(id),
      enabled: enabled && admin,
      retry: false,
    }),
  }
}

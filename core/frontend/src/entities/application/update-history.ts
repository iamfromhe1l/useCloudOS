import { useQuery } from '@tanstack/react-query'

import { request } from '@/shared/api'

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
    queryFn: () => request<{ role: string }>('/api/v1/session'),
  })
  const admin = session.data?.role === 'admin'
  return {
    admin,
    history: useQuery({
      queryKey: [...updateHistoryKey, id],
      queryFn: () => getUpdateHistory(id),
      enabled: enabled && admin,
      retry: false,
    }),
  }
}

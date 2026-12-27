import { useQuery } from '@tanstack/react-query'

import { ApiError, request } from '@/shared/api'

import type { ContainerDetails, ContainerLogs, ContainersResponse, ContainerStats } from './types'
export { ContainerItem } from './ContainerItem'
export { inPortReadScope, usePortReadScope } from './portReadScope'
export type * from './types'
export const containerKeys = {
  all: ['containers'] as const,
  detail: (id: string) => ['containers', id] as const,
  stats: (id: string) => ['containers', id, 'stats'] as const,
  logs: (id: string) => ['containers', id, 'logs'] as const,
}
const path = (id: string) => '/containers/' + encodeURIComponent(id)
export const useContainers = (enabled = true) =>
  useQuery({
    queryKey: containerKeys.all,
    queryFn: () => request<ContainersResponse>('/containers'),
    enabled,
  })
export const useContainer = (id: string) =>
  useQuery({
    queryKey: containerKeys.detail(id),
    queryFn: () => request<ContainerDetails>(path(id)),
    enabled: !!id,
  })
export const logTail = 200
// A denied or removed resource must replace any earlier snapshot, including
// when a subsequent retry encounters a transient transport error.
async function readSnapshot<T>(url: string, signal: AbortSignal) {
  try {
    return await request<T>(url, { signal })
  } catch (error) {
    if (error instanceof ApiError && error.status >= 400 && error.status < 500) return null
    throw error
  }
}

export const useContainerStats = (id: string, enabled = true) =>
  useQuery({
    queryKey: containerKeys.stats(id),
    queryFn: ({ signal }) => readSnapshot<ContainerStats>(path(id) + '/stats', signal),
    enabled: !!id && enabled,
    refetchInterval: 10_000,
  })
export const useContainerLogs = (id: string, enabled = true) =>
  useQuery({
    queryKey: containerKeys.logs(id),
    queryFn: ({ signal }) =>
      readSnapshot<ContainerLogs>(path(id) + '/logs?tail=' + logTail, signal),
    gcTime: 0,
    staleTime: 0,
    enabled: !!id && enabled,
  })
export { containerStatusTone } from './state'

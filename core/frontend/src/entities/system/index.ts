import { useQuery } from '@tanstack/react-query'

import { request } from '@/shared/api'

import { parseCoreBuildVersion } from './build-version'
import { interval, resourcesKey, validateResources } from './resource-session'
import type { SystemInfo, SystemResources } from './types'
export type { CoreBuildVersion } from './build-version'
export { type Observation, type PowerFlag, type PowerReading, readPower } from './power'
export type { SystemInfo, SystemResources } from './types'
export const systemKeys = {
  info: ['system', 'info'],
  buildVersion: ['system', 'build-version'],
  resources: resourcesKey,
} as const
export const useSystemInfo = () =>
  useQuery({ queryKey: systemKeys.info, queryFn: () => request<SystemInfo>('/api/v1/system/info') })
export const useSystemResources = () =>
  useQuery({
    queryKey: systemKeys.resources,
    queryFn: async ({ signal }) => {
      // Let a discarded mount (including StrictMode replay) abort before dispatch.
      await Promise.resolve()
      signal.throwIfAborted()
      return request<SystemResources>('/api/v1/system/resources', {
        signal,
        cache: 'no-store',
      }).then(validateResources)
    },
    refetchInterval: interval,
  })
export const useCoreBuildVersion = () =>
  useQuery({
    queryKey: systemKeys.buildVersion,
    queryFn: async ({ signal }) =>
      parseCoreBuildVersion(await request<unknown>('/api/v1/version', { signal })),
    retry: false,
  })
export { useCoreUpdatePlan } from './core-update-plan'
export { ResourceSample } from './ResourceSample'

import { useQuery } from '@tanstack/react-query'

import { request } from '@/shared/api'

import { type CoreBuildVersion, parseCoreBuildVersion } from './build-version'

const stepIds = [
  'verify-target',
  'check-compatibility',
  'prepare-recovery',
  'install-core',
  'restart-core',
  'verify-running-build',
] as const

export interface CoreUpdatePlan {
  running: CoreBuildVersion
  steps: { id: string; description: string }[]
}

function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid Core update plan')
  return value as Record<string, unknown>
}

// This client understands only the backend's current unavailable contract.
// A future release provider needs an explicit new compatibility contract.
export function parseCoreUpdatePlan(input: unknown): CoreUpdatePlan {
  const raw = record(input)
  const blocker = record(raw.blocker)
  const restart = record(raw.restart)
  if (
    raw.status !== 'unavailable' ||
    raw.target !== null ||
    raw.applicability !== 'unknown' ||
    raw.compatibility !== 'unknown' ||
    blocker.code !== 'TRUSTED_CORE_CHANNEL_UNAVAILABLE' ||
    typeof blocker.message !== 'string' ||
    !blocker.message.trim() ||
    restart.required_after_install !== true ||
    restart.pending !== 'unknown' ||
    !Array.isArray(raw.steps) ||
    raw.steps.length !== stepIds.length
  )
    throw new Error('Unrecognized Core update plan')
  const steps = raw.steps.map((value, index) => {
    const step = record(value)
    if (
      step.id !== stepIds[index] ||
      step.status !== 'blocked' ||
      typeof step.description !== 'string' ||
      !step.description.trim() ||
      step.description.length > 512
    )
      throw new Error('Invalid Core update plan step')
    return { id: stepIds[index]!, description: step.description }
  })
  return { running: parseCoreBuildVersion(raw.running), steps }
}

// Explicit operator action only. Key by authenticated principal; no automatic
// read, polling, retries or cross-account display of a cached response.
export function useCoreUpdatePlan(adminId: string) {
  return useQuery({
    queryKey: ['system', 'core-update-plan', adminId],
    queryFn: async ({ signal }) =>
      parseCoreUpdatePlan(
        await request<unknown>('/api/v1/system/core-update-plan', {
          method: 'GET',
          signal,
          cache: 'no-store',
        }),
      ),
    enabled: false,
    retry: false,
  })
}

import { type RefObject, useState } from 'react'

import { checkSubset, type Job } from '@/shared/api'

export function usePartialCheck(
  planId: string,
  scope: RefObject<AbortController | null>,
  readPlan: (signal: AbortSignal) => Promise<boolean>,
  setPending: (route: string) => void,
  jobs: Job[],
) {
  const [attempt, setAttempt] = useState<{ part: number; error?: string; previous?: string }>()
  const receipt = jobs.find((j) => j.kind === 'check-subset')
  async function runSubset(part: number) {
    const signal = scope.current?.signal
    if (!signal || signal.aborted) return
    setPending('check-subset')
    setAttempt(undefined)
    try {
      await checkSubset(planId, part, signal)
      if (signal.aborted) return
      setAttempt({ part, previous: receipt?.time })
      await readPlan(signal)
    } catch (failure) {
      if (!signal.aborted) setAttempt({ part, error: (failure as Error).message })
    } finally {
      if (!signal.aborted) setPending('')
    }
  }
  return { attempt, receipt, runSubset }
}

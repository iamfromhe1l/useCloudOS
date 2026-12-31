import { useCallback, useEffect, useRef, useState } from 'react'

import { BackupResponseError, type BackupState, planRoute, request } from '@/shared/api'

export function usePlanState(planId: string, onDenied: (message: string) => void) {
  const [plan, setPlan] = useState<{ state: BackupState; read: number }>()
  const state = plan?.state
  const [loadError, setLoadError] = useState('')
  const scope = useRef<AbortController | null>(null)
  const nextRead = useRef(0)
  const appliedRead = useRef(0)

  const readPlan = useCallback(
    async (signal: AbortSignal) => {
      const read = ++nextRead.current
      const canApply = () => !signal.aborted && read > appliedRead.current
      try {
        const next = await request<BackupState>(planRoute('state', planId), undefined, signal)
        if (canApply()) {
          appliedRead.current = read
          setPlan({ state: next, read })
          setLoadError('')
        }
        return true
      } catch (failure) {
        if (
          !signal.aborted &&
          failure instanceof BackupResponseError &&
          [401, 403].includes(failure.status)
        ) {
          scope.current?.abort()
          onDenied(failure.message)
          return false
        }
        if (!canApply()) return false
        appliedRead.current = read
        setLoadError((failure as Error).message || 'Backup state is unavailable.')
        return false
      }
    },
    [onDenied, planId],
  )

  useEffect(() => {
    const controller = new AbortController()
    scope.current = controller
    let timer: number
    async function poll() {
      if (controller.signal.aborted) return
      await readPlan(controller.signal)
      if (!controller.signal.aborted) timer = window.setTimeout(poll, 1500)
    }
    void poll()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [readPlan])

  return { plan, state, loadError, scope, nextRead, readPlan }
}

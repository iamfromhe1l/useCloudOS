import { useCallback, useLayoutEffect, useRef } from 'react'

import type { PlanList } from '@/shared/api'

export function useBackupFocus(planId: string, readiness: boolean, creating: boolean) {
  const planControl = useRef<HTMLSelectElement>(null)
  const readinessControl = useRef<HTMLButtonElement>(null)
  const addControl = useRef<HTMLButtonElement>(null)
  const setupHeading = useRef<HTMLHeadingElement>(null)
  const restoreHeaderFocus = useRef<'plan' | 'readiness' | 'add' | 'setup' | null>(null)
  useLayoutEffect(() => {
    const target = restoreHeaderFocus.current
    restoreHeaderFocus.current = null
    if (target === 'setup' && document.activeElement === document.body)
      setupHeading.current?.focus()
    if (target === 'plan') planControl.current?.focus()
    if (target === 'readiness') readinessControl.current?.focus()
    if (target === 'add') addControl.current?.focus()
  }, [planId, readiness, creating])

  const prepareEmpty = useCallback((hadFocus: boolean) => {
    if (
      hadFocus ||
      [planControl, readinessControl, addControl].some((ref) => ref.current?.matches(':focus'))
    )
      restoreHeaderFocus.current = 'setup'
  }, [])
  return {
    planControl,
    readinessControl,
    addControl,
    setupHeading,
    restoreHeaderFocus,
    prepareEmpty,
  }
}

export function useReadinessFocus(catalog: PlanList | undefined, error: string) {
  const panel = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const hadFocus = useRef(false)
  // A poll can remove a row, filter or disclosure. Respect focus moved while waiting.
  useLayoutEffect(() => {
    // Chromium can still report focus on a just-disabled Open plan button.
    if (
      hadFocus.current &&
      (document.activeElement === document.body ||
        (error && panel.current?.matches(':focus-within')))
    )
      heading.current?.focus()
    hadFocus.current = false
  }, [catalog, error])

  const capture = useCallback(() => {
    hadFocus.current = !!panel.current?.matches(':focus-within')
    return hadFocus.current
  }, [])
  return { panel, heading, capture }
}

import { type RefObject, useCallback, useEffect, useRef } from 'react'

type Intent = { origin: Element | null; release(): void }

/** A retry button can disappear on success. Restore only an explicit, unspent intent. */
export function useRetrySearchFocus(
  isError: boolean,
  refetch: () => Promise<{ isError: boolean }>,
  target: RefObject<HTMLInputElement | null>,
) {
  const pending = useRef<Intent | null>(null)
  const cancel = useCallback(() => {
    pending.current?.release()
    pending.current = null
  }, [])

  function retry() {
    cancel()
    const origin = document.activeElement
    const onFocus = (event: FocusEvent) => {
      // Removing a disabled/outdated button can leave focus on body. A later
      // deliberate focus on another element spends this retry's intent.
      if (event.target !== origin && event.target !== document.body) cancel()
    }
    const intent = {
      origin,
      release: () => document.removeEventListener('focusin', onFocus),
    }
    pending.current = intent
    document.addEventListener('focusin', onFocus)
    const failed = () => {
      if (pending.current === intent) cancel()
    }
    void refetch().then((result) => {
      if (result.isError) failed()
    }, failed)
  }

  useEffect(() => {
    const intent = pending.current
    if (!intent || isError) return
    cancel()
    const active = document.activeElement
    if (active && active !== document.body && active !== intent.origin) return
    target.current?.focus()
  }, [isError, target, cancel])

  useEffect(() => cancel, [cancel])
  return { retry, cancel }
}

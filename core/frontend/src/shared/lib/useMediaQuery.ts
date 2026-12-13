import { useCallback, useSyncExternalStore } from 'react'

function mediaQuery(query: string) {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(query)
    : undefined
}

export function useMediaQuery(query: string) {
  const subscribe = useCallback(
    (notify: () => void) => {
      const media = mediaQuery(query)
      if (!media) return () => {}
      media.addEventListener('change', notify)
      return () => media.removeEventListener('change', notify)
    },
    [query],
  )
  const getSnapshot = useCallback(() => mediaQuery(query)?.matches ?? false, [query])
  return useSyncExternalStore(subscribe, getSnapshot, () => false)
}

/** One viewport breakpoint for shell presentation (not root text scaling). */
export function useCompactShell() {
  return useMediaQuery('(max-width: 599px)')
}

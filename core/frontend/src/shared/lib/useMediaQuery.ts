import { useSyncExternalStore } from 'react'
export function useMediaQuery(query: string) {
  const subscribe = (notify: () => void) => {
    const media = window.matchMedia(query)
    media.addEventListener('change', notify)
    return () => media.removeEventListener('change', notify)
  }
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  )
}

/** One viewport breakpoint for shell presentation (not root text scaling). */
export function useCompactShell() {
  return useMediaQuery('(max-width: 599px)')
}

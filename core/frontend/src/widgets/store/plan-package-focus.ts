import type { RefObject } from 'react'

// A callback ref can detach on any render, not only when a package disappears.
// Restore focus only after the focused element actually leaves the DOM, and
// only while the original plan is still mounted and focus hasn't moved elsewhere.
export function rememberPlanPackage(
  refs: RefObject<Map<string, HTMLButtonElement>>,
  headingRef: RefObject<HTMLHeadingElement | null>,
  id: string,
) {
  return (element: HTMLButtonElement | null) => {
    if (!element) return
    refs.current.set(id, element)
    const heading = headingRef.current
    return () => {
      refs.current.delete(id)
      if (document.activeElement !== element) return
      queueMicrotask(() => {
        if (
          !element.isConnected &&
          heading?.isConnected &&
          document.activeElement === document.body
        )
          heading.focus()
      })
    }
  }
}

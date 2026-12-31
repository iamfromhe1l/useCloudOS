import { useLayoutEffect, useRef } from 'react'

// Pagination temporarily removes the active button. A denied search removes
// the entire form. Follow only the action that owned focus before the read.
export function useFolderFocus(loading: boolean, confirmedOffset?: number) {
  const heading = useRef<HTMLHeadingElement>(null)
  const refresh = useRef<HTMLButtonElement>(null)
  const pending = useRef<{ source: Element; offset?: number } | null>(null)
  function cancel() {
    pending.current = null
  }
  function fromFolder(source: HTMLHeadingElement) {
    if (loading) pending.current = { source }
  }
  function begin(offset?: number) {
    const root = heading.current?.getRootNode()
    const source =
      root instanceof ShadowRoot || root instanceof Document ? root.activeElement : null
    pending.current =
      source && source !== document.body && heading.current?.parentElement?.contains(source)
        ? { source, offset }
        : null
  }
  useLayoutEffect(() => {
    // A different control may itself disappear later, so checking body alone
    // at completion would steal focus after an intentional move.
    document.addEventListener('focusin', cancel, true)
    return () => document.removeEventListener('focusin', cancel, true)
  }, [])
  useLayoutEffect(() => {
    if (loading) return
    const action = pending.current
    cancel()
    if (!action || action.source.isConnected || document.activeElement !== document.body) return
    if (refresh.current) refresh.current.focus()
    else if (action.offset !== undefined && confirmedOffset === action.offset)
      heading.current?.focus()
  }, [loading, confirmedOffset])
  return { heading, refresh, begin, cancel, fromFolder }
}

import { type RefObject, useLayoutEffect } from 'react'

/** A compact footer must leave a usable list, not just fit the viewport. */
export function canStickSelection(width: number, available: number, height: number, rem: number) {
  return (
    rem > 0 &&
    width / rem >= 18 &&
    width / rem < 52.5 &&
    height > 0 &&
    height <= available / 3 &&
    available - height >= 18 * rem
  )
}

/** Reserve actual footer space only when a usable scroll area remains. */
export function useStickySelection(section: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const bar = section.current
    const footer = bar?.parentElement
    const frame = bar?.closest<HTMLElement>('.files-layout')
    if (!footer || !frame || typeof ResizeObserver === 'undefined') return

    function update() {
      if (!footer || !frame) return
      const rem = Number.parseFloat(getComputedStyle(frame.ownerDocument.documentElement).fontSize)
      const height = footer.getBoundingClientRect().height
      const available = frame.clientHeight
      const sticky = canStickSelection(frame.clientWidth, available, height, rem)
      const changed = frame.hasAttribute('data-sticky-selection') !== sticky
      frame.toggleAttribute('data-sticky-selection', sticky)
      if (sticky) frame.style.setProperty('--files-selection-clearance', `${height + rem / 2}px`)
      else frame.style.removeProperty('--files-selection-clearance')
      if (changed) {
        // Resizing can expose or cover the focused row/command. Keep the
        // existing focus and selection, scrolling only inside this workspace.
        const root = frame.getRootNode() as Document | ShadowRoot
        const active = root.activeElement
        if (active instanceof HTMLElement && frame.contains(active)) {
          active.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
        }
      }
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(frame)
    observer.observe(footer)
    return () => {
      observer.disconnect()
      frame.removeAttribute('data-sticky-selection')
      frame.style.removeProperty('--files-selection-clearance')
    }
  }, [section])
}

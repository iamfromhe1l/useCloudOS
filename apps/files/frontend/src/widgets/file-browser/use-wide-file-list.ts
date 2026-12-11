import { type RefObject, useLayoutEffect, useRef, useState } from 'react'

/** Decide from the actual work area's width in rem, not device identity. */
export function useWideFileList(workspace?: RefObject<HTMLDivElement | null>) {
  const localArea = useRef<HTMLDivElement>(null)
  const area = workspace ?? localArea
  const rem = useRef<HTMLSpanElement>(null)
  const [widthInRem, setWidthInRem] = useState(0)
  useLayoutEffect(() => {
    const box = area.current
    const unit = rem.current
    if (!box || !unit) return
    const read = () => {
      const width = box.getBoundingClientRect().width
      const remWidth = unit.getBoundingClientRect().width
      setWidthInRem(remWidth > 0 ? width / remWidth : 0)
    }
    read()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(read)
    observer.observe(box)
    observer.observe(unit)
    return () => observer.disconnect()
  }, [area])
  return { area, rem, wide: widthInRem >= 64, showSidebar: widthInRem >= 52.5 }
}

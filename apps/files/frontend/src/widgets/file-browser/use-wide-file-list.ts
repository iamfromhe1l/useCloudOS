import { useLayoutEffect, useRef, useState } from 'react'

/** Decide from the actual work area's width in rem, not device identity. */
export function useWideFileList() {
  const area = useRef<HTMLDivElement>(null)
  const rem = useRef<HTMLSpanElement>(null)
  const [wide, setWide] = useState(false)
  useLayoutEffect(() => {
    const box = area.current
    const unit = rem.current
    if (!box || !unit) return
    const read = () => {
      const width = box.getBoundingClientRect().width
      const remWidth = unit.getBoundingClientRect().width
      setWide(remWidth > 0 && width >= 56 * remWidth)
    }
    read()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(read)
    observer.observe(box)
    observer.observe(unit)
    return () => observer.disconnect()
  }, [])
  return { area, rem, wide }
}

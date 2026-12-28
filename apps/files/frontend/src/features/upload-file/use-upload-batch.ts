import { useLayoutEffect, useRef } from 'react'
export type Batch = {
  stop: boolean
  unmounted: boolean
  cancel?: () => void
}

export function useUploadBatch(writable: boolean) {
  const batch = useRef<Batch | null>(null)
  useLayoutEffect(
    () => () => {
      if (!batch.current) return
      batch.current.unmounted = true
      batch.current.stop = true
      batch.current.cancel?.()
    },
    [],
  )
  useLayoutEffect(() => {
    function stop() {
      const active = batch.current
      if (!active) return
      active.stop = true
      active.cancel?.()
    }
    if (!writable) stop()
    window.addEventListener('offline', stop)
    window.addEventListener('online', stop)
    return () => {
      window.removeEventListener('offline', stop)
      window.removeEventListener('online', stop)
    }
  }, [writable])
  return batch
}

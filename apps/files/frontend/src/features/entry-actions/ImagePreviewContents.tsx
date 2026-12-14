import { ErrorState, Spinner } from '@usecloud/ui'
import { useEffect, useState } from 'react'

import { type PreviewImageFormat, readImagePreview } from '@/shared/api'

type ImageState = { type: 'loading' } | { type: 'error' } | { type: 'ready'; url: string }

export function ImagePreviewContents({
  name,
  path,
  format,
}: {
  name: string
  path: string
  format: PreviewImageFormat
}) {
  const [state, setState] = useState<ImageState>({ type: 'loading' })
  useEffect(() => {
    const controller = new AbortController()
    let url: string | undefined
    const timer = window.setTimeout(() => {
      controller.abort()
      setState({ type: 'error' })
    }, 10_000)
    void readImagePreview(path, format, controller.signal)
      .then((image) => {
        if (controller.signal.aborted) return
        url = URL.createObjectURL(image)
        setState({ type: 'ready', url })
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ type: 'error' })
      })
      .finally(() => window.clearTimeout(timer))
    return () => {
      window.clearTimeout(timer)
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [path, format])
  if (state.type === 'loading')
    return (
      <p role="status" className="flex items-center gap-2 text-body-small">
        <Spinner />
        Loading image…
      </p>
    )
  if (state.type === 'error')
    return (
      <ErrorState
        title="Unable to preview image"
        message="This file could not be displayed as a supported PNG or JPEG."
      />
    )
  return (
    <div className="grid min-h-0 min-w-0 place-items-center overflow-hidden rounded-shape-overlay-inner bg-surface-container-low p-3">
      <img
        src={state.url}
        alt={name}
        className="max-h-[55dvh] max-w-full object-contain"
        onError={() => setState({ type: 'error' })}
      />
    </div>
  )
}

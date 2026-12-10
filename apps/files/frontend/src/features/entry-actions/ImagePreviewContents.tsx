import { ErrorState, PillButton, Spinner } from '@usecloud/ui'
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react'

import { type PreviewImageFormat, readImagePreview } from '@/shared/api'

type ImageState = { type: 'loading' } | { type: 'error' } | { type: 'ready'; url: string }

type Zoom = { mode: 'fit' } | { mode: 'scale'; value: number }

const MIN_SCALE = 0.1
const MAX_SCALE = 8
const ZOOM_STEP = 1.25

function clampScale(value: number) {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, value))
}

function containScale(
  naturalWidth: number,
  naturalHeight: number,
  boxWidth: number,
  boxHeight: number,
) {
  if (naturalWidth <= 0 || naturalHeight <= 0 || boxWidth <= 0 || boxHeight <= 0) return 1
  return Math.min(1, boxWidth / naturalWidth, boxHeight / naturalHeight)
}

function ImageViewer({ url, name }: { url: string; name: string }) {
  const [zoom, setZoom] = useState<Zoom>({ mode: 'fit' })
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null)
  const [box, setBox] = useState<{ width: number; height: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const viewport = useRef<HTMLDivElement>(null)

  // The viewport is mounted only once the image is ready, so observing it
  // here always attaches to a rendered element.
  useEffect(() => {
    const element = viewport.current
    if (!element) return
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (rect) setBox({ width: rect.width, height: rect.height })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const fit =
    natural && box ? containScale(natural.width, natural.height, box.width, box.height) : 1
  const scale = zoom.mode === 'fit' ? fit : zoom.value
  const width = natural ? natural.width * scale : 0
  const height = natural ? natural.height * scale : 0
  const overflowX = width > (box?.width ?? 0)
  const overflowY = height > (box?.height ?? 0)

  function zoomBy(factor: number) {
    setZoom((current) => {
      const base = current.mode === 'fit' ? fit : current.value
      return { mode: 'scale', value: clampScale(base * factor) }
    })
  }

  function onViewportKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === '+' || event.key === '=') {
      event.preventDefault()
      zoomBy(ZOOM_STEP)
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault()
      zoomBy(1 / ZOOM_STEP)
    } else if (event.key === '0') {
      event.preventDefault()
      setZoom({ mode: 'fit' })
    }
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return
    if (!overflowX && !overflowY) return
    const element = viewport.current
    if (!element) return
    element.setPointerCapture(event.pointerId)
    let lastX = event.clientX
    let lastY = event.clientY
    const move = (moveEvent: globalThis.PointerEvent) => {
      element.scrollLeft -= moveEvent.clientX - lastX
      element.scrollTop -= moveEvent.clientY - lastY
      lastX = moveEvent.clientX
      lastY = moveEvent.clientY
    }
    const stop = () => {
      element.removeEventListener('pointermove', move)
      element.removeEventListener('pointerup', stop)
      element.removeEventListener('pointercancel', stop)
    }
    element.addEventListener('pointermove', move)
    element.addEventListener('pointerup', stop)
    element.addEventListener('pointercancel', stop)
  }

  if (failed)
    return (
      <ErrorState
        title="Unable to preview image"
        message="This file could not be displayed as a supported PNG or JPEG."
      />
    )

  /* eslint-disable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex -- A named, keyboard-focusable scroll region: focus keeps the zoom shortcuts (+/-/0) reachable and pointer drag pans an oversized image. */
  return (
    <div className="flex min-h-0 min-w-0 flex-col gap-2">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <p className="text-body-small text-on-surface-variant">
          {natural ? `${natural.width} × ${natural.height} px` : '…'}
        </p>
        <div className="flex items-center gap-1">
          <PillButton
            tone="quiet"
            iconOnly
            aria-label="Zoom out"
            disabled={scale <= MIN_SCALE}
            onClick={() => zoomBy(1 / ZOOM_STEP)}
          >
            −
          </PillButton>
          <span
            aria-live="polite"
            className="min-w-14 text-center text-label-medium text-on-surface-variant"
          >
            {Math.round(scale * 100)}%
          </span>
          <PillButton
            tone="quiet"
            iconOnly
            aria-label="Zoom in"
            disabled={scale >= MAX_SCALE}
            onClick={() => zoomBy(ZOOM_STEP)}
          >
            +
          </PillButton>
          <PillButton
            tone="quiet"
            aria-pressed={zoom.mode === 'fit'}
            onClick={() => setZoom({ mode: 'fit' })}
          >
            Fit
          </PillButton>
          <PillButton
            tone="quiet"
            aria-pressed={zoom.mode === 'scale' && zoom.value === 1}
            onClick={() => setZoom({ mode: 'scale', value: 1 })}
          >
            100%
          </PillButton>
        </div>
      </div>
      <div
        ref={viewport}
        role="region"
        tabIndex={0}
        aria-label="Image view area"
        onKeyDown={onViewportKeyDown}
        onPointerDown={onPointerDown}
        className={
          'max-h-[55dvh] min-h-0 min-w-0 overflow-auto rounded-shape-medium bg-surface-container-low focus-visible:outline-2 focus-visible:outline-primary ' +
          (overflowX || overflowY ? 'cursor-grab active:cursor-grabbing' : '')
        }
      >
        <img
          src={url}
          alt={name}
          draggable={false}
          onLoad={(event) =>
            setNatural({
              width: event.currentTarget.naturalWidth,
              height: event.currentTarget.naturalHeight,
            })
          }
          onError={() => setFailed(true)}
          style={{ width, height }}
          className="m-auto block max-w-none select-none"
        />
      </div>
    </div>
  )
  /* eslint-enable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */
}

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
  return <ImageViewer key={path} url={state.url} name={name} />
}

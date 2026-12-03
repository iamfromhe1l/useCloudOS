import { ErrorState, PillButton, Spinner } from '@usecloud/ui'
import { Dialog } from '@usecloud/ui/overlays'
import { useEffect, useRef, useState } from 'react'

import { type PreviewImageFormat,readTextPreview, TextPreviewError } from '@/shared/api'

import { ImagePreviewContents } from './ImagePreviewContents'

type PreviewState =
  { type: 'loading' } | { type: 'error'; message: string } | { type: 'text'; text: string }

function PreviewContents({ path }: { path: string }) {
  const [state, setState] = useState<PreviewState>({ type: 'loading' })
  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      controller.abort()
      setState({
        type: 'error',
        message: 'Loading timed out. Close and reopen the preview to try again.',
      })
    }, 10_000)
    void readTextPreview(path, controller.signal)
      .then(
        (text) => {
          if (!controller.signal.aborted) setState({ type: 'text', text })
        },
        (error: unknown) => {
          if (!controller.signal.aborted) {
            setState({
              type: 'error',
              message:
                error instanceof TextPreviewError
                  ? error.message + '.'
                  : 'The text preview could not be loaded.',
            })
          }
        },
      )
      .finally(() => window.clearTimeout(timer))
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [path])
  if (state.type === 'loading')
    return (
      <p role="status" className="flex items-center gap-2 text-body-small">
        <Spinner />
        Loading preview…
      </p>
    )
  if (state.type === 'error') return <ErrorState message={state.message} />
  if (state.text === '') return <p className="text-body-medium">This file is empty.</p>
  /* eslint-disable jsx-a11y/no-noninteractive-tabindex -- A named scroll region must be keyboard focusable. */
  return (
    <div
      role="region"
      tabIndex={0}
      aria-label="File contents"
      className="min-w-0 overflow-auto rounded-shape-medium bg-surface-container-low p-3 text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
    >
      <pre className="font-mono text-body-small wrap-anywhere whitespace-pre-wrap">
        {state.text}
      </pre>
    </div>
  )
  /* eslint-enable jsx-a11y/no-noninteractive-tabindex */
}

export function FilePreviewDialog({
  open,
  onClose,
  portal,
  path,
  name,
  kind,
  returnFocus,
}: {
  open: boolean
  onClose: () => void
  portal: HTMLElement
  path: string
  name: string
  kind: 'text' | PreviewImageFormat
  returnFocus: () => void
}) {
  const closeButton = useRef<HTMLButtonElement>(null)
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <Dialog.Portal container={portal}>
        <Dialog.Overlay className="fixed inset-0 z-90 bg-scrim/60" />
        <Dialog.Content
          className="fixed top-1/2 left-1/2 z-100 flex max-h-[85dvh] w-[min(90vw,640px)] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-shape-extra-large border border-outline-variant bg-surface-container-high p-5 text-on-surface"
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            closeButton.current?.focus()
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            returnFocus()
          }}
        >
          <div className="min-w-0">
            <Dialog.Title className="text-title-large font-semibold">
              {kind !== 'text' ? 'Image preview' : 'Text preview'}
            </Dialog.Title>
            <Dialog.Description
              title={name}
              className="truncate text-body-small text-on-surface-variant"
            >
              {name}
            </Dialog.Description>
          </div>
          {open &&
            (kind !== 'text' ? (
              <ImagePreviewContents key={path} path={path} name={name} format={kind} />
            ) : (
              <PreviewContents key={path} path={path} />
            ))}
          <div className="flex shrink-0 justify-end">
            <Dialog.Close asChild>
              <PillButton ref={closeButton} tone="quiet">
                Close
              </PillButton>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

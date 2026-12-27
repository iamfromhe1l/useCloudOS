import { ErrorState, PillButton, Spinner } from '@usecloud/ui'
import { Dialog } from '@usecloud/ui/overlays'
import { useEffect, useRef, useState } from 'react'

import {
  contentURL,
  type PreviewImageFormat,
  readTextPreview,
  readImagePreview,
} from '@/shared/api'
import { parseCsvPreview } from '@/shared/api/csv-preview'
import { PreviewError } from '@/shared/api/preview-bytes'

type Kind = 'text' | PreviewImageFormat
type PreviewState =
  | { type: 'loading' }
  | { type: 'error'; error: PreviewError }
  | { type: 'image'; url: string }
  | { type: 'text'; text: string; rows: string[][] | null }

function PreviewContents({
  path,
  name,
  kind,
  size,
  focusClose,
}: {
  path: string
  name: string
  kind: Kind
  size: number
  focusClose: () => void
}) {
  const [state, setState] = useState<PreviewState>({ type: 'loading' })
  const [attempt, retry] = useState(0)
  const [plainText, setPlainText] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let url: string | undefined
    const timer = window.setTimeout(() => {
      controller.abort()
      setState({ type: 'error', error: new PreviewError('timeout') })
    }, 10000)
    async function load() {
      try {
        if (kind === 'text') {
          const text = await readTextPreview(path, signal, size)
          if (!signal.aborted)
            setState({
              type: 'text',
              text,
              rows: name.toLowerCase().endsWith('.csv') ? parseCsvPreview(text) : null,
            })
        } else {
          const image = await readImagePreview(path, kind, signal, size)
          if (signal.aborted) return
          url = URL.createObjectURL(image)
          setState({ type: 'image', url })
        }
      } catch (error) {
        if (!signal.aborted)
          setState({
            type: 'error',
            error: error instanceof PreviewError ? error : new PreviewError('interrupted'),
          })
      } finally {
        window.clearTimeout(timer)
      }
    }
    void load()
    return () => {
      window.clearTimeout(timer)
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [path, name, kind, size, attempt])
  if (state.type === 'loading')
    return (
      <p role="status" className="flex items-center gap-2 text-body-small">
        <Spinner />
        {kind === 'text' ? 'Loading preview…' : 'Loading image…'}
      </p>
    )
  if (state.type === 'error') {
    const { reason, message } = state.error
    return (
      <div className="space-y-3">
        <ErrorState
          title={kind === 'text' ? 'Unable to preview text' : 'Unable to preview image'}
          message={message}
        />
        {(reason === 'interrupted' || reason === 'timeout') && (
          <PillButton
            onClick={() => {
              focusClose()
              setState({ type: 'loading' })
              retry((value) => value + 1)
            }}
          >
            Retry preview
          </PillButton>
        )}
        {(reason === 'text' || reason === 'image') && (
          <a
            className="inline-flex min-h-11 items-center text-primary underline"
            href={contentURL(path)}
            download
          >
            Download original
          </a>
        )}
      </div>
    )
  }
  if (state.type === 'image')
    return (
      <div className="grid min-h-0 min-w-0 place-items-center overflow-hidden rounded-shape-overlay-inner bg-surface-container-low p-3">
        <img
          src={state.url}
          alt={name}
          className="max-h-[55dvh] max-w-full object-contain"
          onError={() => {
            URL.revokeObjectURL(state.url)
            setState({ type: 'error', error: new PreviewError('image') })
          }}
        />
      </div>
    )
  if (state.text === '') return <p className="text-body-medium">This file is empty.</p>
  const rows = plainText ? null : state.rows
  /* eslint-disable jsx-a11y/no-noninteractive-tabindex -- A named scroll region must be keyboard focusable. */
  return (
    <div className="flex min-h-0 min-w-0 flex-col gap-2">
      {state.rows && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
          <p aria-live="polite" className="text-body-small text-on-surface-variant">
            {plainText
              ? 'Plain text'
              : `${state.rows.length} rows, ${state.rows[0]?.length ?? 0} columns`}
          </p>
          <PillButton tone="quiet" onClick={() => setPlainText(!plainText)}>
            {plainText ? 'Show table' : 'Show plain text'}
          </PillButton>
        </div>
      )}
      <div
        role="region"
        tabIndex={0}
        aria-label="File contents"
        className="min-w-0 overflow-auto rounded-shape-row bg-surface-container-low p-3 text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
      >
        {rows ? (
          <table className="w-full border-collapse text-start text-body-small">
            <caption className="sr-only">CSV table</caption>
            <tbody>
              {rows.map((row, rowIndex) => (
                // The read-only table uses the record and column positions as stable identities.
                <tr key={rowIndex}>
                  {row.map((cell, columnIndex) => (
                    <td
                      key={columnIndex}
                      className="min-w-24 border border-outline-variant px-3 py-2 align-top wrap-anywhere whitespace-pre-wrap"
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <pre className="font-mono text-body-small wrap-anywhere whitespace-pre-wrap">
            {state.text}
          </pre>
        )}
      </div>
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
  size,
  modifiedAt,
  returnFocus,
}: {
  open: boolean
  onClose: () => void
  portal: HTMLElement
  path: string
  name: string
  kind: Kind
  size: number
  modifiedAt: string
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
          className="files-preview fixed z-100 flex min-w-0 flex-col gap-3 overflow-y-auto rounded-shape-overlay border border-outline-variant bg-surface-container-high p-4 text-on-surface"
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            closeButton.current?.focus()
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            returnFocus()
          }}
        >
          <header className="flex shrink-0 flex-wrap items-start justify-between gap-2">
            <div className="files-detail-heading min-w-0 flex-1">
              <Dialog.Title className="text-title-large font-semibold">
                {kind !== 'text' ? 'Image preview' : 'Text preview'}
              </Dialog.Title>
              <Dialog.Description
                title={name}
                className="text-body-small wrap-anywhere text-on-surface-variant"
              >
                {name}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <PillButton ref={closeButton} tone="quiet">
                Close
              </PillButton>
            </Dialog.Close>
          </header>
          {open && (
            <PreviewContents
              key={JSON.stringify([path, kind, size, modifiedAt])}
              path={path}
              name={name}
              kind={kind}
              size={size}
              focusClose={() => closeButton.current?.focus()}
            />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

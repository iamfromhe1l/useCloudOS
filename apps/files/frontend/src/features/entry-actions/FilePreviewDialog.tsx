import { ErrorState, PillButton, Spinner } from '@usecloud/ui'
import { Dialog } from '@usecloud/ui/overlays'
import { useEffect, useRef, useState } from 'react'

import { type PreviewImageFormat, readTextPreview, TextPreviewError } from '@/shared/api'
import { parseCsvPreview } from '@/shared/api/csv-preview'

import { ImagePreviewContents } from './ImagePreviewContents'

type PreviewState =
  | { type: 'loading' }
  | { type: 'error'; message: string }
  | { type: 'text'; text: string; rows: string[][] | null }

function PreviewContents({ path, csv }: { path: string; csv: boolean }) {
  const [state, setState] = useState<PreviewState>({ type: 'loading' })
  const [plainText, setPlainText] = useState(false)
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
          if (!controller.signal.aborted)
            setState({ type: 'text', text, rows: csv ? parseCsvPreview(text) : null })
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
  }, [path, csv])
  if (state.type === 'loading')
    return (
      <p role="status" className="flex items-center gap-2 text-body-small">
        <Spinner />
        Loading preview…
      </p>
    )
  if (state.type === 'error') return <ErrorState message={state.message} />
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
        className="min-w-0 overflow-auto rounded-shape-medium bg-surface-container-low p-3 text-on-surface focus-visible:outline-2 focus-visible:outline-primary"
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
          className="files-preview fixed z-100 flex min-w-0 flex-col gap-3 overflow-y-auto rounded-shape-large border border-outline-variant bg-surface-container-high p-4 text-on-surface"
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
          {open &&
            (kind !== 'text' ? (
              <ImagePreviewContents key={path} path={path} name={name} format={kind} />
            ) : (
              <PreviewContents key={path} path={path} csv={name.toLowerCase().endsWith('.csv')} />
            ))}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

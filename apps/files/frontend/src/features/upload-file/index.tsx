import { useQueryClient } from '@tanstack/react-query'
import { useAppContext } from '@usecloud/app-sdk/react'
import { ErrorState, Icon, PillButton, Progress } from '@usecloud/ui'
import { Dialog } from '@usecloud/ui/overlays'
import { type RefObject, useEffect, useRef, useState } from 'react'

import { fileKeys } from '@/entities/file-entry'
import { uploadFile } from '@/shared/api'
import { UploadRequestError } from '@/shared/api/upload-request-error'

import { FileDropOverlay } from './FileDropOverlay'
import { MAX_UPLOAD_SELECTION, planUploads } from './upload-plan'
import { UploadOutcome } from './UploadOutcome'
import { useFileDrop } from './use-file-drop'

type Report = {
  name: string
  state: 'ready' | 'active' | 'uploaded' | 'stopped' | 'error'
  detail: string
}
type Batch = {
  stop: boolean
  unmounted: boolean
  cancel?: () => void
}

export function UploadFile({
  path,
  writable,
  startDisabled,
  max,
  portal,
  dropTarget,
}: {
  path: string
  writable: boolean
  startDisabled: boolean
  max: number
  portal: HTMLElement
  dropTarget?: RefObject<HTMLDivElement | null>
}) {
  const input = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const batch = useRef<Batch | null>(null)
  const [reports, setReports] = useState<Report[]>([])
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState<{ index: number; percent: number }>()
  const [error, setError] = useState('')
  const client = useQueryClient()
  const host = useAppContext()
  const disabled = !writable || startDisabled
  const uploadedCount = reports.filter(({ state }) => state === 'uploaded').length
  const hovering = useFileDrop(
    dropTarget,
    disabled,
    reports.length > 0,
    (files) => {
      void select(files)
    },
    setError,
  )

  useEffect(
    () => () => {
      if (!batch.current) return
      batch.current.unmounted = true
      batch.current.stop = true
      batch.current.cancel?.()
    },
    [],
  )
  useEffect(() => {
    if (writable || !batch.current) return
    batch.current.stop = true
    batch.current.cancel?.()
  }, [writable])
  useEffect(() => {
    if (!running && reports.length) close.current?.focus()
  }, [running, reports.length])

  async function select(files: File[]) {
    if (disabled || reports.length || batch.current || !files.length) return
    setError('')
    if (files.length > MAX_UPLOAD_SELECTION) {
      setError('Select up to 20 files at a time.')
      return
    }
    const items = planUploads(files, path, max)
    const run: Batch = { stop: false, unmounted: false }
    batch.current = run
    setRunning(true)
    setReports(
      items.map(({ file, error: detail }) => ({
        name: file.name,
        state: detail ? 'error' : 'ready',
        detail: detail ?? 'Not started',
      })),
    )
    let transferFailed = false
    const update = (index: number, state: Report['state'], detail: string) => {
      if (!run.unmounted)
        setReports((current) =>
          current.map((item, i) => (i === index ? { ...item, state, detail } : item)),
        )
    }

    try {
      for (const [index, item] of items.entries()) {
        if (run.stop) break
        if (item.error) continue
        update(index, 'active', 'Uploading')
        setProgress({ index, percent: 0 })
        try {
          const task = uploadFile(item.path, item.file, (percent) => {
            if (!run.stop && !run.unmounted) setProgress({ index, percent })
          })
          run.cancel = task.cancel
          await task.promise
          update(index, 'uploaded', 'Uploaded')
        } catch (reason) {
          if (reason instanceof DOMException && reason.name === 'AbortError') {
            update(index, 'stopped', 'Cancelled in browser. Check the folder before trying again.')
            break
          }
          transferFailed = true
          if (reason instanceof UploadRequestError && reason.status > 0 && reason.status < 500) {
            update(index, 'error', reason.message)
            if (reason.status === 409 || reason.status === 413) continue
          } else {
            update(
              index,
              'error',
              'Upload outcome could not be confirmed. Check the folder before trying again.',
            )
          }
          break
        } finally {
          run.cancel = undefined
          if (!run.unmounted) setProgress(undefined)
        }
      }
    } finally {
      batch.current = null
      if (!run.unmounted) {
        setRunning(false)
        if (transferFailed && host.permissions.includes('notifications.send')) {
          void host.notifications
            .push('A Files upload did not complete. Check Files for details.')
            .catch(() => {})
        }
      }
      void client.invalidateQueries({ queryKey: fileKeys.all })
    }
  }

  return (
    <div className="min-w-0 space-y-2">
      {hovering && <FileDropOverlay />}
      <input
        ref={input}
        type="file"
        multiple
        aria-label="Choose files to upload"
        tabIndex={-1}
        className="sr-only"
        disabled={disabled || running}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ''
          void select(files)
        }}
      />
      <PillButton
        ref={trigger}
        tone="primary"
        icon={<Icon name="upload" className="size-5" />}
        disabled={disabled}
        aria-disabled={running || undefined}
        onClick={() => {
          if (!running) input.current?.click()
        }}
      >
        Upload files
      </PillButton>
      {error && <ErrorState message={error} />}
      <Dialog.Root
        open={reports.length > 0}
        onOpenChange={(open) => {
          if (!open && !batch.current) setReports([])
        }}
      >
        <Dialog.Portal container={portal}>
          <Dialog.Overlay className="fixed inset-0 z-90 bg-scrim/60" />
          <Dialog.Content
            className="fixed top-1/2 left-1/2 z-100 flex max-h-[85dvh] w-[min(90vw,540px)] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-shape-extra-large border border-outline-variant bg-surface-container-high p-5 text-on-surface"
            onOpenAutoFocus={(event) => {
              event.preventDefault()
              close.current?.focus()
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              trigger.current?.focus()
            }}
          >
            <Dialog.Title className="text-title-large">Upload files</Dialog.Title>
            <Dialog.Description className="text-body-medium text-on-surface-variant">
              Files upload one at a time. Existing files are not replaced.
            </Dialog.Description>
            <p className="text-body-medium wrap-anywhere">
              Destination: Shared storage{path ? ' / ' + path : ''}
            </p>
            <p role="status" className="text-body-small">
              {uploadedCount} of {reports.length} uploaded
            </p>
            <ul
              aria-label="Upload results"
              className="min-h-0 divide-y divide-outline-variant overflow-auto"
            >
              {reports.map(({ name, detail }, index) => (
                <li key={index} className="space-y-1 py-2 text-body-small wrap-anywhere">
                  <p>{name}</p>
                  <p className="text-on-surface-variant">{detail}</p>
                  {progress?.index === index && (
                    <Progress label={'Uploading ' + name} value={progress.percent} />
                  )}
                </li>
              ))}
            </ul>
            {!running && <UploadOutcome complete={uploadedCount === reports.length} />}
            <div className="flex justify-end">
              {running ? (
                <PillButton
                  ref={close}
                  tone="quiet"
                  onClick={() => {
                    const active = batch.current
                    if (!active || active.stop) return
                    active.stop = true
                    active.cancel?.()
                  }}
                >
                  Cancel upload
                </PillButton>
              ) : (
                <Dialog.Close asChild>
                  <PillButton ref={close} tone="quiet">
                    Close
                  </PillButton>
                </Dialog.Close>
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  )
}

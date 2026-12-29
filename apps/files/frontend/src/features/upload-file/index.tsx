import { useQueryClient } from '@tanstack/react-query'
import { useAppContext } from '@usecloud/app-sdk/react'
import { ErrorState, Icon, PillButton } from '@usecloud/ui'
import { Dialog } from '@usecloud/ui/overlays'
import { type RefObject, useEffect, useRef, useState } from 'react'

import { fileKeys } from '@/entities/file-entry'
import { uploadFile } from '@/shared/api'
import { UploadRequestError } from '@/shared/api/upload-request-error'

import { FileDropOverlay } from './FileDropOverlay'
import { MAX_UPLOAD_SELECTION, planUploads, type UploadItem } from './upload-plan'
import { UploadDetails } from './UploadDetails'
import { useFileDrop } from './use-file-drop'
import { type Batch, useUploadBatch } from './use-upload-batch'
import { type Report, useUploadReview } from './use-upload-review'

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
  const batch = useUploadBatch(writable)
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

  const review = useUploadReview(
    path,
    !!reports.length && !running && !disabled,
    reports,
    (index, item) => {
      void transfer([item], index)
    },
  )
  useEffect(() => {
    if (reports.length) close.current?.focus()
  }, [running, reports.length])

  async function select(files: File[]) {
    if (disabled || reports.length || batch.current || !files.length) return
    setError('')
    if (files.length > MAX_UPLOAD_SELECTION) {
      setError('Select up to 20 files at a time.')
      return
    }
    await transfer(planUploads(files, path, max))
  }
  async function transfer(items: UploadItem[], single?: number) {
    if (disabled || batch.current) return
    const run: Batch = { stop: false, unmounted: false }
    batch.current = run
    setRunning(true)
    if (single === undefined)
      setReports(
        items.map((original) => {
          const { file, error: detail } = original
          return {
            original: detail ? undefined : original,
            name: file.name,
            state: detail ? 'error' : 'ready',
            detail: detail ?? 'Not started',
          }
        }),
      )
    let transferFailed = false
    const update = (index: number, state: Report['state'], detail: string) => {
      if (!run.unmounted)
        setReports((current) =>
          current.map((item, i) =>
            i === index
              ? {
                  ...item,
                  state,
                  detail,
                  original: state === 'uploaded' ? undefined : item.original,
                }
              : item,
          ),
        )
    }

    try {
      for (const [position, item] of items.entries()) {
        const index = single ?? position
        if (run.stop || !navigator.onLine) break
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
            update(index, 'unknown', 'Cancelled in browser')
            break
          }
          transferFailed = true
          if (
            reason instanceof UploadRequestError &&
            [400, 401, 403, 404, 409, 413, 422].includes(reason.status)
          ) {
            update(index, 'error', reason.message)
            if (reason.status === 409 || reason.status === 413) continue
          } else {
            update(index, 'unknown', 'Upload outcome could not be confirmed.')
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
        setReports((current) =>
          current.map((item) => (item.state === 'ready' ? { ...item, state: 'cancelled' } : item)),
        )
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
    <div className="files-upload min-w-0 space-y-2">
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
        shape="pill"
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
            className="fixed top-1/2 left-1/2 z-100 flex max-h-[85dvh] w-[min(90vw,540px)] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-shape-overlay border border-outline-variant bg-surface-container-high p-4 text-on-surface"
            onOpenAutoFocus={(event) => {
              event.preventDefault()
              close.current?.focus()
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault()
              trigger.current?.focus()
            }}
          >
            <Dialog.Title className="shrink-0 text-title-large">Upload files</Dialog.Title>
            <UploadDetails
              path={path}
              reports={reports}
              review={review}
              uploadedCount={uploadedCount}
              progress={progress}
              running={running}
            />
            <div className="flex shrink-0 items-center justify-end gap-2">
              {!running && uploadedCount < reports.length && (
                <p className="min-w-0 flex-1 text-body-small wrap-anywhere text-on-surface-variant">
                  Closing clears this selection.
                </p>
              )}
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

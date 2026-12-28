import { ErrorState, PillButton, StatusChip } from '@usecloud/ui'
import { Dialog } from '@usecloud/ui/overlays'
import { useEffect, useRef, useState } from 'react'

import type { FileEntry } from '@/entities/file-entry'

import { type FolderRequest, FolderScope } from './folder'
import { folderError } from './folder-archive'
import { prepareSelectionZip, selectionZipPlan } from './prepare-selection'
import { SelectionSummary } from './SelectionSummary'
import { prepareServerArchive } from './server-archive'
import { MAX_ENTRIES, MAX_TOTAL_BYTES } from './zip-store'

export function DownloadSelection(props: SelectionProps) {
  return <ZipDialog {...props} />
}

type SelectionProps = {
  portal: HTMLElement
  selected: readonly FileEntry[]
  disabled: boolean
  showSelectionHint: boolean
}

export function ZipDialog({
  portal,
  selected,
  disabled,
  showSelectionHint,
  folder,
  dismiss,
  restore,
}: SelectionProps & { folder?: FolderRequest; dismiss?: () => void; restore?: () => void }) {
  const plan = selectionZipPlan(selected)
  const [includeHidden, setIncludeHidden] = useState(false)
  const [files, setFiles] = useState<readonly FileEntry[]>([])
  const [prepared, setPrepared] = useState<Blob>()
  const [server, setServer] = useState(false)
  const [completed, setCompleted] = useState(0)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [cancelled, setCancelled] = useState(false)
  const active = useRef<AbortController | null>(null)
  const objectURL = useRef<string | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const save = useRef<HTMLButtonElement>(null)

  function clear() {
    active.current?.abort()
    active.current = null
    if (objectURL.current) URL.revokeObjectURL(objectURL.current)
    objectURL.current = null
  }
  useEffect(() => clear, [])
  useEffect(() => {
    if (pending) cancel.current?.focus()
    else if (prepared) save.current?.focus()
    else if (cancelled || error) close.current?.focus()
  }, [pending, prepared, cancelled, error])

  function changeOpen(open: boolean) {
    if (open && (disabled || (!folder && (plan.error || !selected.length)))) return
    clear()
    setServer(false)
    if (!open) dismiss?.()
    setIncludeHidden(false)
    setFiles(open ? selected : [])
    setPrepared(undefined)
    setCompleted(0)
    setPending(false)
    setCancelled(false)
    setError('')
  }

  function cancelPreparation() {
    if (!folder) {
      active.current?.abort()
      return
    }
    clear()
    setPending(false)
  }

  async function prepare() {
    if (disabled || active.current) return
    const request = new AbortController()
    active.current = request
    setCompleted(0)
    setError('')
    setCancelled(false)
    setPending(true)
    const timeout = window.setTimeout(() => {
      if (active.current !== request) return
      cancelPreparation()
      setError('Preparing the ZIP timed out.')
    }, 60_000)
    try {
      const zip = folder
        ? await folder.adapter.prepare(folder.path, includeHidden, request.signal)
        : server
          ? await prepareServerArchive(files, request.signal)
          : await prepareSelectionZip(files, request.signal, (count) => {
              if (active.current === request) setCompleted(count)
            })
      if (active.current === request && !request.signal.aborted) setPrepared(zip)
    } catch (reason) {
      if (active.current === request && !request.signal.aborted) {
        setError(
          folder
            ? folderError(reason)
            : reason instanceof Error
              ? reason.message
              : 'Could not prepare the ZIP.',
        )
      }
    } finally {
      window.clearTimeout(timeout)
      if (active.current === request) {
        active.current = null
        setPending(false)
      }
    }
  }

  function download() {
    if (!prepared) return
    const url = objectURL.current ?? URL.createObjectURL(prepared)
    objectURL.current = url
    const link = document.createElement('a')
    link.href = url
    link.download = folder ? 'folder.zip' : 'files-selection.zip'
    link.click()
  }

  return (
    <Dialog.Root open={!!folder || files.length > 0} onOpenChange={changeOpen}>
      {!folder && (
        <Dialog.Trigger asChild>
          <PillButton
            tone="quiet"
            ref={trigger}
            disabled={disabled || !selected.length || !!plan.error}
            title={plan.error || undefined}
          >
            Download ZIP
          </PillButton>
        </Dialog.Trigger>
      )}
      {plan.error && !disabled && (!plan.selectionError || showSelectionHint) && (
        <p className="text-body-small text-on-surface-variant sm:basis-full">{plan.error}</p>
      )}
      <Dialog.Portal container={portal}>
        <Dialog.Overlay className="fixed inset-0 z-90 bg-scrim/60" />
        <Dialog.Content
          className="fixed top-1/2 left-1/2 z-100 flex max-h-[85dvh] w-[min(90vw,540px)] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 overflow-y-auto rounded-shape-overlay border border-outline-variant bg-surface-container-high p-3 text-on-surface sm:p-4 [&>*]:shrink-0"
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            close.current?.focus()
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            if (restore) restore()
            else trigger.current?.focus()
          }}
        >
          <Dialog.Title className="text-title-large">
            {folder ? 'Download folder' : 'Download selection as ZIP'}
          </Dialog.Title>
          {folder ? (
            <FolderScope
              path={folder.path}
              includeHidden={includeHidden}
              pending={pending}
              change={
                folder.adapter.supportsHidden && !prepared
                  ? (value) => {
                      setIncludeHidden(value)
                      setError('')
                      setCancelled(false)
                    }
                  : undefined
              }
            />
          ) : (
            <>
              <SelectionSummary files={files} />
              {!prepared && (
                <label className="flex min-h-11 items-center gap-2 text-body-medium">
                  <input
                    type="checkbox"
                    className="size-4 shrink-0 accent-primary"
                    checked={server}
                    disabled={pending}
                    onChange={(event) => {
                      setServer(event.target.checked)
                      setError('')
                      setCancelled(false)
                    }}
                  />
                  Prepare on the server
                </label>
              )}
            </>
          )}
          {error && <ErrorState title="No archive created" message={error} />}
          {(pending || prepared || cancelled) && (
            <p role="status" className="text-body-small">
              <StatusChip tone={prepared ? 'success' : cancelled ? 'neutral' : 'info'}>
                {prepared
                  ? 'ZIP ready to save.'
                  : cancelled
                    ? 'Preparation cancelled.'
                    : folder || server
                      ? 'Preparing ZIP on the server…'
                      : completed + ' of ' + files.length + ' files read'}
              </StatusChip>
            </p>
          )}
          {!folder && !prepared && !pending && (
            <p className="text-label-medium text-on-surface-variant">
              Up to {MAX_ENTRIES} files · {MAX_TOTAL_BYTES / (1024 * 1024)} MiB total
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            {pending ? (
              <PillButton
                ref={cancel}
                tone="quiet"
                onClick={() => {
                  cancelPreparation()
                  setCancelled(true)
                }}
              >
                Cancel preparation
              </PillButton>
            ) : (
              <>
                <Dialog.Close asChild>
                  <PillButton ref={close} tone="quiet">
                    Close
                  </PillButton>
                </Dialog.Close>
                {prepared ? (
                  <PillButton ref={save} tone="primary" onClick={download}>
                    Save ZIP
                  </PillButton>
                ) : (
                  <PillButton tone="primary" disabled={disabled} onClick={() => void prepare()}>
                    Prepare ZIP
                  </PillButton>
                )}
              </>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

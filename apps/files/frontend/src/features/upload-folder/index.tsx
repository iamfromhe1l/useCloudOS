import { useQueryClient } from '@tanstack/react-query'
import { PillButton } from '@usecloud/ui'
import { Dialog } from '@usecloud/ui/overlays'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { fileKeys, formatBytes } from '@/entities/file-entry'

import { type Plan, planFolder } from './plan'
import { transfer } from './transfer'

type Props = { path: string; portal: HTMLElement; disabled: boolean; max: number }

export function UploadFolder({ path, portal, disabled, max }: Props) {
  const [open, setOpen] = useState(false)
  // Keep an open report on permission loss, but do not crowd a read-only toolbar.
  if (disabled && !open) return null
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <PillButton disabled={disabled} tone="neutral" shape="pill">
          Upload folder
        </PillButton>
      </Dialog.Trigger>
      {open && (
        <Dialog.Portal container={portal}>
          <Dialog.Overlay className="fixed inset-0 z-90 bg-scrim/60" />
          <FolderReview path={path} max={max} disabled={disabled} />
        </Dialog.Portal>
      )}
    </Dialog.Root>
  )
}

function FolderReview({ path, max, disabled }: Omit<Props, 'portal'>) {
  const client = useQueryClient()
  const picker = useRef<HTMLInputElement>(null)
  const action = useRef<HTMLButtonElement>(null)
  const active = useRef<AbortController | null>(null)
  const [plan, setPlan] = useState<Plan>()
  const [states, setStates] = useState(new Map<string, string>())
  const [message, setMessage] = useState('')
  const [phase, setPhase] = useState<'review' | 'running' | 'finished'>('review')
  const supported = 'webkitdirectory' in document.createElement('input')
  const running = phase === 'running'
  const finished = phase === 'finished'
  useLayoutEffect(() => {
    if (disabled) active.current?.abort()
  }, [disabled])
  useLayoutEffect(() => {
    const stop = () => active.current?.abort()
    window.addEventListener('offline', stop)
    return () => {
      window.removeEventListener('offline', stop)
      stop()
      active.current = null
    }
  }, [])
  useEffect(() => {
    if (phase !== 'review') action.current?.focus()
  }, [phase])
  async function start() {
    if (!plan || active.current || disabled || phase !== 'review') return
    const controller = new AbortController()
    active.current = controller
    setPhase('running')
    const result = await transfer(plan, controller.signal, (name, state) => {
      if (active.current === controller) setStates((old) => new Map(old).set(name, state))
    })
    void client.invalidateQueries({ queryKey: fileKeys.all })
    if (active.current !== controller) return
    active.current = null
    setMessage(result)
    setPhase('finished')
  }
  return (
    <Dialog.Content
      onEscapeKeyDown={(event) => {
        if (running) {
          event.preventDefault()
          active.current?.abort()
        }
      }}
      onInteractOutside={(event) => {
        if (running) event.preventDefault()
      }}
      className="fixed top-1/2 left-1/2 z-100 flex max-h-[85dvh] w-[min(92vw,560px)] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-shape-overlay bg-surface-container-high p-5 text-on-surface"
    >
      <Dialog.Title className="text-title-large">
        {finished ? 'Folder results' : 'Upload folder'}
      </Dialog.Title>
      <div
        role="region"
        aria-label="Folder upload details"
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- keyboard scrolling of long plans
        tabIndex={0}
        className="-mx-1 min-h-0 space-y-3 overflow-y-auto px-1 text-body-medium wrap-anywhere"
      >
        <Dialog.Description>Destination: Shared storage{path && ' / ' + path}</Dialog.Description>
        {phase === 'review' && (
          <>
            <p>
              Creates a new folder. No merging or replacing. Only files returned by your browser are
              included, including any hidden files. Empty folders are omitted.
            </p>
            <p className="text-body-small text-on-surface-variant">
              Up to 20 files, 60 entries, 12 folder levels and {formatBytes(max)} total.
            </p>
            {supported ? (
              <>
                <input
                  hidden
                  type="file"
                  ref={(node) => {
                    picker.current = node
                    if (node) node.webkitdirectory = true
                  }}
                  onChange={(event) => {
                    const files = event.currentTarget.files
                    if (!files || disabled) return
                    try {
                      setPlan(planFolder(files, path, max))
                      setMessage('')
                    } catch (error) {
                      setPlan(undefined)
                      setMessage(error instanceof Error ? error.message : 'Unsupported selection.')
                    }
                    event.currentTarget.value = ''
                  }}
                />
                <PillButton
                  tone="neutral"
                  disabled={disabled}
                  onClick={() => picker.current?.click()}
                >
                  {plan ? 'Choose another folder' : 'Choose local folder'}
                </PillButton>
              </>
            ) : (
              <p>Folder selection is unavailable. Use Upload files for individual files.</p>
            )}
          </>
        )}
        {plan && (
          <>
            <p className="text-title-medium">
              {plan.count} files · {plan.steps.length - plan.count} folders ·{' '}
              {formatBytes(plan.bytes)}
            </p>
            <ul aria-label="Folder contents" className="divide-y divide-outline-variant">
              {plan.steps.map((step) => (
                <li
                  key={step.path}
                  className="flex flex-wrap justify-between gap-2 py-2 text-body-small"
                >
                  <span className="min-w-0 whitespace-pre-wrap">
                    <bdi>{step.relative}</bdi>
                    {step.file ? ' · ' + formatBytes(step.file.size) : ' /'}
                  </span>
                  <span className="text-on-surface-variant">
                    {states.get(step.path) ??
                      (finished ? 'Not sent' : running ? 'Waiting' : step.file ? 'File' : 'Folder')}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <p role="status" className="text-body-medium wrap-anywhere">
        {running
          ? 'Checking and sending one item at a time…'
          : message || (disabled ? 'Shared storage unavailable.' : '')}
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        {running ? (
          <PillButton ref={action} onClick={() => active.current?.abort()}>
            Stop upload
          </PillButton>
        ) : (
          <>
            <Dialog.Close asChild>
              <PillButton ref={action} tone="quiet">
                {finished ? 'Close' : 'Cancel'}
              </PillButton>
            </Dialog.Close>
            {plan && !finished && (
              <PillButton disabled={disabled} onClick={() => void start()}>
                Create and upload
              </PillButton>
            )}
          </>
        )}
      </div>
    </Dialog.Content>
  )
}

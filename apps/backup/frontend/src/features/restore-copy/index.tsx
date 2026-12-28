import { Button, Icon, StatusChip } from '@usecloud/ui'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { useCopySession } from './CopySession'
import { valid } from './paths'
import { type CopyPoint, CopyRefused, createCopy, reviewCopy } from './transfer'

export { CopySession } from './CopySession'
export { valid as validCopyPath } from './paths'

const field =
  'w-full min-w-0 rounded-shape-control border border-[var(--uc-outline)] bg-[var(--uc-surface)] text-on-surface p-3'
type Step = 'closed' | 'edit' | 'checking' | 'review' | 'reading' | 'writing' | 'done' | 'uncertain'

export function RestoreCopy({
  point,
  name,
  time,
  blocked,
  onClose,
}: {
  point: CopyPoint
  name: string
  time: string
  blocked: boolean
  onClose?: () => void
}) {
  const session = useCopySession()
  const locked = blocked || !session || session.blocked
  const [step, setStep] = useState<Step>(onClose ? 'edit' : 'closed')
  const [folder, setFolder] = useState('')
  const [filename, setFilename] = useState('Restored-' + point.source.split('/').at(-1))
  const [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)
  const section = useRef<HTMLElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const opened = useRef(false)
  useLayoutEffect(() => () => active.current?.abort(), [])
  useEffect(() => {
    if (step === 'closed') {
      if (opened.current) trigger.current?.focus()
      return
    }
    opened.current = true
    if (step === 'edit' && !error) input.current?.focus()
    else section.current?.focus()
  }, [step, error])
  useEffect(() => {
    if (blocked && (step === 'checking' || step === 'reading')) active.current?.abort()
  }, [blocked, step])
  const target = folder === '/' ? filename : folder + '/' + filename
  const selection = { ...point, target }
  const pending = step === 'checking' || step === 'reading' || step === 'writing'
  async function run(write: boolean) {
    if (active.current || locked) return
    if (!valid(target) || filename.includes('/') || point.source === target) {
      setError(
        'Use an existing Shared folder and a different file path. Enter / for the Shared root.',
      )
      return
    }
    const controller = new AbortController()
    active.current = controller
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(60000)])
    setError('')
    setStep(write ? 'reading' : 'checking')
    const operation = write ? session.begin(controller.signal) : undefined
    try {
      if (write)
        await createCopy(selection, signal, () => {
          if (operation) operation.writing = true
          setStep('writing')
        })
      else await reviewCopy(selection, signal)
      if (operation) session.finish(operation)
      setStep(write ? 'done' : 'review')
    } catch (reason) {
      const refused = reason instanceof CopyRefused
      if (operation)
        session.finish(operation, operation.writing && !refused ? 'uncertain' : undefined)
      if (operation?.writing) {
        setError(refused ? reason.message : 'Creation was not confirmed. No automatic retry.')
        setStep('uncertain')
      } else {
        setError(
          signal.aborted
            ? 'Stopped before writing. No copy created.'
            : reason instanceof Error
              ? reason.message
              : 'Could not check the copy.',
        )
        setStep('edit')
      }
    } finally {
      active.current = null
    }
  }
  if (step === 'closed')
    return (
      <div className="flex flex-wrap items-center gap-3">
        <strong className="min-w-0 [overflow-wrap:anywhere]">
          Shared / <bdi>{point.source}</bdi>
        </strong>
        <Button ref={trigger} tone="primary" disabled={blocked} onClick={() => setStep('edit')}>
          Restore as a copy
        </Button>
      </div>
    )
  return (
    <section
      className="@container grid min-w-0 gap-3 rounded-shape-large bg-surface-container p-3 [overflow-wrap:anywhere]"
      ref={section}
      tabIndex={-1}
      aria-label="Restore as a copy"
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">Restore as a copy</h3>
        {step === 'review' && <StatusChip tone="info">Review destination</StatusChip>}
        {step === 'uncertain' && <StatusChip tone="warning">Not confirmed</StatusChip>}
      </header>
      <div className="grid min-w-0 gap-2 @min-[32rem]:grid-cols-[1fr_auto_1fr]">
        <div className="grid min-w-0 content-center gap-1 rounded-shape-medium bg-surface p-3">
          <span className="flex items-center gap-2 text-label-medium text-on-surface-variant">
            <Icon name="backup" className="size-5 shrink-0" />{' '}
            {point.file ? 'Saved file' : 'Historical file'}
          </span>
          <strong>
            Shared / <bdi>{point.source}</bdi>
          </strong>
          <span className="text-sm text-on-surface-variant">
            {name} · {new Date(time).toLocaleString()}
          </span>
        </div>
        <Icon
          name="arrowBack"
          className="size-5 -rotate-90 place-self-center text-on-surface-variant @min-[32rem]:rotate-180"
        />
        <div className="grid min-w-0 content-center gap-2 rounded-shape-medium bg-secondary-container p-3 text-on-secondary-container">
          <span className="flex items-center gap-2 text-label-medium">
            <Icon name="folder" className="size-5 shrink-0" /> New copy
          </span>
          {step === 'edit' ? (
            <>
              <label className="grid min-w-0 gap-1">
                Existing Shared folder
                <input
                  ref={input}
                  className={field}
                  value={folder}
                  onChange={(e) => setFolder(e.target.value)}
                  placeholder="Recovered or / for Shared root"
                />
              </label>
              <label className="grid min-w-0 gap-1">
                New file name
                <input
                  className={field}
                  value={filename}
                  onChange={(e) => setFilename(e.target.value)}
                />
              </label>
            </>
          ) : (
            <strong>
              Shared / <bdi>{target}</bdi>
            </strong>
          )}
        </div>
      </div>
      {(step === 'edit' || step === 'review') && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <StatusChip tone="neutral">Up to 8 MiB</StatusChip>
          <span>Existing files cannot be replaced.</span>
        </div>
      )}
      {error && (
        <p
          className="rounded-shape-medium bg-error-container p-3 text-on-error-container"
          role="alert"
        >
          {error}
        </p>
      )}
      {pending && (
        <p role="status">
          {step === 'writing'
            ? 'Creating the copy. If interrupted, check Files before trying again.'
            : step === 'reading'
              ? 'Verifying the saved file…'
              : 'Checking the destination…'}
        </p>
      )}
      {step === 'done' && (
        <p
          className="rounded-shape-medium bg-success-container p-3 text-on-success-container"
          role="status"
        >
          Copy created in Shared. The original was not changed.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {step === 'edit' && (
          <Button disabled={locked || !folder || !filename} onClick={() => void run(false)}>
            Review copy
          </Button>
        )}
        {step === 'review' && (
          <>
            <Button tone="primary" disabled={locked} onClick={() => void run(true)}>
              Confirm and create copy
            </Button>
            <Button tone="neutral" onClick={() => setStep('edit')}>
              Change destination
            </Button>
          </>
        )}
        {pending ? (
          step !== 'writing' && (
            <Button tone="neutral" onClick={() => active.current?.abort()}>
              Cancel
            </Button>
          )
        ) : (
          <Button
            tone="quiet"
            onClick={() => {
              setError('')
              if (onClose) onClose()
              else setStep('closed')
            }}
          >
            Close copy review
          </Button>
        )}
      </div>
      <details className="text-sm text-on-surface-variant">
        <summary className="cursor-pointer py-3 font-medium">Snapshot and transfer details</summary>
        <p>Plan: {point.plan}</p>
        <p>Snapshot: {point.snapshot}</p>
        <p>
          {point.file
            ? 'Backup must verify the snapshot before sending this file through your browser to Files.'
            : 'Backup checks the saved SHA-256 before sending the file through this browser to Files.'}
        </p>
      </details>
    </section>
  )
}

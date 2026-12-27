import { Button } from '@usecloud/ui'
import { useEffect, useRef, useState } from 'react'

import { type CopyPoint, createCopy, reviewCopy } from './transfer'

const field =
  'min-w-0 rounded-shape-control border border-[var(--uc-outline)] bg-[var(--uc-surface)] p-3'
function valid(path: string) {
  return (
    new TextEncoder().encode(path).length <= 4096 &&
    path
      .split('/')
      .every(
        (part) =>
          part &&
          part.trim() === part &&
          part !== '.' &&
          part !== '..' &&
          !part.startsWith('.upload-') &&
          !/[\\%\p{Cc}\p{Cf}]/u.test(part) &&
          new TextEncoder().encode(part).length <= 255,
      )
  )
}
type Step = 'closed' | 'edit' | 'checking' | 'review' | 'reading' | 'writing' | 'done' | 'uncertain'

export function RestoreCopy({
  point,
  name,
  time,
  blocked,
}: {
  point: CopyPoint
  name: string
  time: string
  blocked: boolean
}) {
  const [step, setStep] = useState<Step>('closed')
  const [folder, setFolder] = useState('')
  const [filename, setFilename] = useState('Restored-' + point.source.split('/').at(-1))
  const [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)
  const section = useRef<HTMLElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const opened = useRef(false)
  useEffect(() => () => active.current?.abort(), [])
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
    if (active.current || blocked) return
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
    let writing = false
    try {
      if (write)
        await createCopy(selection, signal, () => {
          writing = true
          setStep('writing')
        })
      else await reviewCopy(selection, signal)
      setStep(write ? 'done' : 'review')
    } catch (reason) {
      if (writing) {
        setError(reason instanceof Error ? reason.message : 'Check the destination in Files.')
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
      <Button ref={trigger} tone="neutral" disabled={blocked} onClick={() => setStep('edit')}>
        Restore as a copy
      </Button>
    )
  return (
    <section
      className="grid min-w-0 gap-3 rounded-shape-large bg-surface-container p-4"
      ref={section}
      tabIndex={-1}
      aria-label="Restore as a copy"
    >
      <h3 className="font-medium">Restore as a copy</h3>
      <p className="break-all">
        Plan: <bdi>{name}</bdi> ({point.plan}) · {new Date(time).toLocaleString()}
      </p>
      <p className="break-all">Snapshot: {point.snapshot}</p>
      <p className="break-all">
        Original: Shared / <bdi>{point.source}</bdi>
      </p>
      {step === 'edit' ? (
        <>
          <label className="grid gap-1">
            Existing Shared folder
            <input
              ref={input}
              className={field}
              value={folder}
              onChange={(e) => setFolder(e.target.value)}
              placeholder="Recovered or / for Shared root"
            />
          </label>
          <label className="grid gap-1">
            New file name
            <input
              className={field}
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
            />
          </label>
        </>
      ) : (
        <p className="break-all">
          Copy: Shared / <bdi>{target}</bdi>
        </p>
      )}
      {(step === 'edit' || step === 'review') && (
        <p>
          Up to 8 MiB. After confirmation, Backup checks the saved checksum and sends the file
          through this browser to Files. Existing files cannot be replaced.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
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
        <p role="status">Copy created in Shared. The original was not changed.</p>
      )}
      <div className="flex flex-wrap gap-2">
        {step === 'edit' && (
          <Button disabled={blocked || !folder || !filename} onClick={() => void run(false)}>
            Review copy
          </Button>
        )}
        {step === 'review' && (
          <>
            <Button tone="primary" disabled={blocked} onClick={() => void run(true)}>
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
            tone="neutral"
            onClick={() => {
              setError('')
              setStep('closed')
            }}
          >
            Close copy review
          </Button>
        )}
      </div>
    </section>
  )
}

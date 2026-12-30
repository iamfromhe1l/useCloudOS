import { useLayoutEffect, useRef, useState } from 'react'

import { readFilesystems } from '@/entities/storage'
import { ApiError } from '@/shared/api'
import { formatBytes } from '@/shared/lib'
import { PillButton, TonalSurface } from '@/shared/ui'

import { compareLocation, locations, type Reading, reading } from './storage-readings'

function Values({ before, after }: { before: number; after: number }) {
  // Do not suggest equal values when rounding masks a small change.
  const exact = before !== after && formatBytes(before) === formatBytes(after)
  const value = (n: number) => (exact ? n + ' B' : formatBytes(n))
  return (
    <dd className="w-full text-on-surface-variant">
      <span className="sr-only">Before </span>
      <span className="inline-block max-w-full">{value(before)}</span> →{' '}
      <span className="sr-only">After </span>
      <span className="inline-block max-w-full">{value(after)}</span>
    </dd>
  )
}

function Changes({ first, last }: { first: Reading; last: Reading }) {
  return (
    <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] gap-1">
      {locations.map((path) => {
        const result = compareLocation(first, last, path)
        const title = path === '/' ? 'System · /' : 'Data · /data'
        return (
          <div
            key={path}
            role="group"
            aria-label={title}
            className="min-w-0 space-y-2 rounded-shape-panel-inner bg-surface-container-high p-3 @max-[14rem]:px-2"
          >
            <h4 className="text-title-medium font-semibold">{title}</h4>
            {result.metrics ? (
              <dl className="space-y-2">
                {result.metrics.map((metric) => (
                  <div
                    key={metric.label}
                    className="flex flex-wrap items-baseline justify-between gap-x-2 tabular-nums"
                  >
                    <dt>{metric.label}</dt>
                    <dd className="text-title-medium font-semibold">{metric.delta}</dd>
                    <Values before={metric.before} after={metric.after} />
                  </div>
                ))}
              </dl>
            ) : (
              <p>{result.reason}. No comparison.</p>
            )}
            {result.access && <p>Access: {result.access}</p>}
          </div>
        )
      })}
    </div>
  )
}

export function StorageComparison({ checking = false }: { checking?: boolean }) {
  const task = useRef<AbortController | null>(null)
  const [first, setFirst] = useState<Reading>()
  const [last, setLast] = useState<Reading>()
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const button = useRef<HTMLButtonElement>(null)
  function cancel() {
    if (!task.current) return
    task.current.abort()
    task.current = null
    setPending(false)
    setNotice('Reading cancelled.')
  }
  useLayoutEffect(() => {
    window.addEventListener('offline', cancel)
    return () => {
      window.removeEventListener('offline', cancel)
      task.current?.abort()
      task.current = null
    }
  }, [])
  function reset() {
    setFirst(undefined)
    setLast(undefined)
    setNotice('')
    setError('')
    button.current?.focus()
  }
  async function run() {
    if (task.current) return cancel()
    if (last) {
      reset()
      return
    }
    if (checking) return
    if (!navigator.onLine) {
      setError('Offline. Try again when connected.')
      return
    }
    const controller = new AbortController()
    task.current = controller
    setPending(true)
    setNotice('')
    setError('')
    try {
      const snapshot = reading(await readFilesystems(controller.signal))
      if (controller.signal.aborted) return
      if (first) setLast(snapshot)
      else setFirst(snapshot)
    } catch (cause) {
      if (controller.signal.aborted) return
      if (cause instanceof ApiError && [401, 403].includes(cause.status)) {
        setFirst(undefined)
        setError('Access not confirmed. Readings cleared.')
      } else setError('Could not get a fresh reading. Try again.')
    } finally {
      if (task.current === controller) {
        task.current = null
        setPending(false)
      }
    }
  }
  return (
    <section
      aria-label="Compare space"
      className="@container min-w-0 text-body-small wrap-anywhere"
    >
      <TonalSurface className="space-y-3 @max-[14rem]:px-2">
        <h3 className="text-title-medium font-semibold">Compare space</h3>
        <p className="text-on-surface-variant">
          Readings stay here until you leave. Paths can share space and do not identify drives.
        </p>
        <div className="flex flex-wrap gap-2">
          <PillButton
            ref={button}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && event.repeat) event.preventDefault()
            }}
            tone={pending || last ? 'neutral' : 'primary'}
            aria-disabled={(checking && !pending && !last) || undefined}
            onClick={run}
          >
            {pending
              ? 'Cancel'
              : last
                ? 'Start over'
                : first
                  ? 'Compare now'
                  : 'Save first reading'}
          </PillButton>
          {first && !pending && !last && (
            <PillButton tone="quiet" onClick={reset}>
              Start over
            </PillButton>
          )}
        </div>
        <div role="status" className="space-y-1 empty:hidden">
          {first && (
            <p>
              Received by this browser:{' '}
              <time dateTime={first.at.toISOString()}>{first.at.toLocaleString()}</time>
              {last && (
                <>
                  {' '}
                  → <time dateTime={last.at.toISOString()}>{last.at.toLocaleString()}</time>
                </>
              )}
            </p>
          )}
          {pending ? <p>Reading space…</p> : notice && <p>{notice}</p>}
        </div>
        {error && (
          <p role="alert" className="text-error">
            {error}
          </p>
        )}
        {first && last && <Changes first={first} last={last} />}
      </TonalSurface>
    </section>
  )
}

import { useLayoutEffect, useRef, useState } from 'react'

import { ApiError } from '@/shared/api'
import { Icon, PillButton, TonalSurface } from '@/shared/ui'

import { denied, historyPage } from './api'
import type { Entry } from './model'
import { type Decision, type Timeline, timeline } from './timeline'

const labels = { approved: 'Approved', renewed: 'Renewed', revoked: 'Revoked' }
const icons = { approved: 'checkCircle', renewed: 'refresh', revoked: 'stop' } as const
const date = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'medium',
  timeZone: 'UTC',
})
function When({ value }: { value: string }) {
  return <time dateTime={value}>{date.format(new Date(value))}</time>
}

export function History({
  pin,
  invalidate,
}: {
  pin: Entry
  invalidate: (denied: boolean) => void
}) {
  const [state, set] = useState<'closed' | 'loading' | 'error' | Timeline>('closed')
  const active = useRef<AbortController | null>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  useLayoutEffect(
    () => () => {
      active.current?.abort()
    },
    [],
  )
  function close() {
    active.current?.abort()
    active.current = null
    set('closed')
  }
  async function load(before?: Decision) {
    if (active.current) return
    const job = new AbortController()
    active.current = job
    set('loading')
    try {
      const data = await historyPage(pin, job.signal, before?.revision)
      if (!job.signal.aborted) set(timeline(data, pin, before))
    } catch (error) {
      if (job.signal.aborted) return
      if (denied(error)) invalidate(true)
      else if (error instanceof ApiError && [404, 409].includes(error.status)) invalidate(false)
      else set('error')
    } finally {
      if (active.current === job) active.current = null
    }
  }
  const page = typeof state === 'object' ? state : null
  useLayoutEffect(() => {
    if (state !== 'closed' && toggle.current === document.activeElement)
      toggle.current?.scrollIntoView({ block: 'start' })
  }, [state])
  return (
    <section
      aria-label="Decision history"
      className="min-w-0 space-y-2 wrap-anywhere [@media(max-width:320px)]:-mx-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <PillButton
          ref={toggle}
          className="scroll-mt-5"
          tone="tonal"
          aria-expanded={state !== 'closed'}
          onClick={() => (state === 'closed' ? void load() : close())}
        >
          {state === 'closed'
            ? 'Decision history'
            : state === 'loading'
              ? 'Cancel history'
              : 'Hide history'}
        </PillButton>
        {state === 'error' && (
          <PillButton
            onClick={() => {
              toggle.current?.focus()
              void load()
            }}
          >
            Retry history
          </PillButton>
        )}
      </div>
      {state === 'loading' && <p role="status">Loading decisions…</p>}
      {state === 'error' && <p role="alert">History unavailable. No events shown.</p>}
      {page && (
        <TonalSurface className="space-y-2 p-3 text-body-small [@media(max-width:320px)]:px-1">
          <h3 className="text-title-medium font-semibold">Decision history</h3>
          <p role="status" className="text-on-surface-variant">
            Newest first · UTC · Page{' '}
            {1 + (Number(pin.revision) - Number(page.events[0]!.revision)) / 20}
          </p>
          <ol className="space-y-3">
            {page.events.map((event) => (
              <li key={event.revision} className="flex flex-wrap gap-2">
                <span
                  className={event.action === 'revoked' ? 'text-error' : 'text-on-surface-variant'}
                >
                  <Icon name={icons[event.action]} className="size-5" />
                </span>
                <div className="min-w-0 flex-1 basis-40">
                  <p className="font-semibold">{labels[event.action]}</p>
                  <When value={event.at} />
                  {event.expires && (
                    <p className="text-on-surface-variant">
                      Expiry · <When value={event.expires} />
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
          {page.older && (
            <PillButton
              tone="tonal"
              onClick={() => {
                toggle.current?.focus()
                void load(page.older)
              }}
            >
              Older decisions
            </PillButton>
          )}
        </TonalSurface>
      )}
    </section>
  )
}

import { useLayoutEffect, useRef, useState } from 'react'

import { type useApplicationRegistry } from '@/entities/application'
import { useNotifications, useNotificationSession } from '@/entities/notification'
import { Icon, PillButton, Tooltip } from '@/shared/ui'

import styles from './ControlCenter.module.css'
import { Messages } from './Messages'

type Registry = ReturnType<typeof useApplicationRegistry>
function Feed({
  registry,
  actor,
  pending,
}: {
  registry: Registry
  actor: string
  pending: boolean
}) {
  const query = useNotifications(actor, pending)
  const busy = pending || query.fetchStatus !== 'idle'
  const rows = !busy && query.isSuccess ? (query.data.rows ?? undefined) : undefined
  const failed = query.isError || query.data?.rows === null
  const retry = useRef<HTMLButtonElement>(null)
  const [retrying, setRetrying] = useState(false)
  const focused = useRef<HTMLElement | null>(null)
  const paused = pending && query.isSuccess && query.fetchStatus === 'idle'
  const panel = useRef<HTMLElement>(null)
  const resume = useRef<string | undefined>(undefined)
  useLayoutEffect(() => {
    const region = panel.current
    if (!region) return
    // Keep focus inside the dialog while sensitive controls are absent.
    if (
      focused.current &&
      !focused.current.isConnected &&
      document.activeElement === document.body
    ) {
      resume.current = paused ? focused.current.dataset.notice : undefined
      if (resume.current) region.focus({ preventScroll: true })
      else retry.current?.focus()
    }
    if (!paused && resume.current) {
      const key = resume.current
      resume.current = undefined
      if (document.activeElement === region) {
        const target = region.querySelector<HTMLElement>('[data-notice="' + key + '"]')
        ;(target ?? retry.current)?.focus()
      }
    }
  })
  const caption = busy
    ? query.fetchStatus === 'paused'
      ? 'Waiting for connection…'
      : 'Loading notifications…'
    : failed
      ? query.data?.knownEmpty
        ? 'Notifications unavailable. Last known: no recent system events.'
        : 'Notifications unavailable.'
      : rows?.length === 0
        ? 'No recent system events'
        : undefined
  const label =
    failed || (retrying && busy)
      ? 'Retry notifications'
      : retrying
        ? 'Refresh notifications — Retry notifications succeeded'
        : 'Refresh notifications'
  const bell = rows?.length === 0 && !retrying
  return (
    <section
      ref={panel}
      tabIndex={-1}
      aria-label="Notifications"
      className={styles.notifications}
      onFocusCapture={(e) => {
        focused.current = e.target
      }}
      onBlurCapture={(e) => {
        if (e.relatedTarget) {
          focused.current = null
          resume.current = undefined
        }
      }}
    >
      <div className="min-w-0">
        <h2>Notifications</h2>
        {caption && <p role="status">{caption}</p>}
      </div>
      <Tooltip label={label}>
        <PillButton
          ref={retry}
          aria-label={label}
          tone={bell ? 'quiet' : 'tonal'}
          iconOnly={bell}
          className={bell ? '!-m-3 !text-on-surface' : 'px-2'}
          aria-disabled={busy}
          onBlur={() => setRetrying(false)}
          onClick={() => {
            if (!busy) {
              setRetrying(failed)
              void query.refetch({ cancelRefetch: false })
            }
          }}
        >
          {bell ? (
            <Icon name="notifications" className="size-5" />
          ) : retrying && busy ? (
            'Retrying…'
          ) : failed ? (
            'Retry notifications'
          ) : (
            'Refresh'
          )}
        </PillButton>
      </Tooltip>
      {(!!rows?.length || (paused && !!query.data?.rows?.length)) && (
        <div className="mt-2 grid w-full min-w-0 gap-2">
          <Messages rows={rows} registry={registry} />
        </div>
      )}
    </section>
  )
}
export function NotificationReview({ registry }: { registry: Registry }) {
  const { actor, pending } = useNotificationSession()
  // ConnectionGate reloads the shell on identity changes. Do not read for the next actor here.
  const [owner] = useState(actor)
  return actor && actor === owner ? (
    <Feed key={actor} actor={actor} pending={pending} registry={registry} />
  ) : (
    <section className={styles.notifications}>
      <h2>Notifications</h2>
      <p role="status">{pending ? 'Loading notifications…' : 'Session unconfirmed.'}</p>
    </section>
  )
}

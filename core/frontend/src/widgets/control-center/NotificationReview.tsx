import { useId, useLayoutEffect, useRef, useState } from 'react'

import { type useApplicationRegistry, useRegistryBlock } from '@/entities/application'
import {
  type Notification,
  useNotifications,
  useNotificationSession,
} from '@/entities/notification'
import { ApiError } from '@/shared/api'
import { formatTimestamp } from '@/shared/lib'
import { Icon, PillButton, SelectField, TextField, Tooltip } from '@/shared/ui'

import styles from './ControlCenter.module.css'

type Registry = ReturnType<typeof useApplicationRegistry>
function sourceId(id: string) {
  return /^[a-z][a-z0-9-]{0,62}$/.test(id) ? id : '?'
}
function sourceLabel(id: string, data: Registry['data']) {
  if (id === '?') return 'Unknown source'
  const matches = [
    ...(data?.systemApplications ?? []),
    ...(data?.applications ?? []).map((a) => a.manifest.metadata),
  ].filter((a) => a.id === id)
  const name = matches.length === 1 ? matches[0]?.name : undefined
  if (typeof name !== 'string' || !name.trim()) return id
  return name.toLowerCase() !== id ? name + ' · ' + id : name
}
function Message({ item, source }: { item: Notification; source: string }) {
  const messageId = useId()
  const [full, setFull] = useState(false)
  const characters = Array.from(item.message)
  const long = characters.length > 110 || item.message.split('\n').length > 3
  const stamp = /^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:\d{2})$/.test(item.createdAt)
    ? formatTimestamp(item.createdAt)
    : 'Not available'
  return (
    <li className="grid min-w-0 gap-1 rounded-shape-panel-inner bg-surface p-3 @max-[16rem]:px-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <strong className="text-label-large">
          <bdi>{source}</bdi>
        </strong>
        {stamp === 'Not available' ? (
          <span>Time unknown</span>
        ) : (
          <time className="text-body-small text-on-surface-variant" dateTime={item.createdAt}>
            {stamp}
          </time>
        )}
      </div>
      {long && (
        <PillButton
          tone="quiet"
          className="justify-self-start"
          aria-controls={messageId}
          aria-expanded={full}
          onClick={() => setFull(!full)}
        >
          {full ? 'Show less' : 'Full message'}
        </PillButton>
      )}
      <p id={messageId} dir="auto" className={full ? 'whitespace-pre-wrap' : ''}>
        {long && !full
          ? characters.slice(0, 105).join('').split('\n').slice(0, 3).join(' ') + '…'
          : item.message}
      </p>
    </li>
  )
}

function Messages({ rows, registry }: { rows: Notification[]; registry: Registry }) {
  const [term, search] = useState('')
  const [source, filter] = useState('')
  const blocked = useRegistryBlock()
  const data =
    registry.isSuccess && registry.fetchStatus === 'idle' && !blocked ? registry.data : undefined
  const sources = new Map<string, number>()
  for (const { appId } of rows) {
    const id = sourceId(appId)
    sources.set(id, (sources.get(id) ?? 0) + 1)
  }
  const needle = term.trim().toLowerCase()
  const visible = rows.filter(
    (row) =>
      (!source || sourceId(row.appId) === source) && row.message.toLowerCase().includes(needle),
  )
  return (
    <>
      <div className="grid min-w-0 gap-2 @min-[22rem]:grid-cols-2">
        <SelectField
          label="Source"
          value={source}
          onChange={(e) => filter(e.target.value)}
          className="px-2"
        >
          <option value="">All</option>
          {[...sources].map(([id, count]) => (
            <option key={id} value={id}>
              {sourceLabel(id, data)} ({count})
            </option>
          ))}
        </SelectField>
        <TextField
          label="Search messages"
          variant="filled"
          type="search"
          autoComplete="off"
          value={term}
          onChange={(e) => search(e.target.value)}
          className="px-2"
        />
      </div>
      <p role="status" className="text-on-surface-variant">
        {source && (
          <>
            <bdi>{sourceLabel(source, data)}</bdi> ·{' '}
          </>
        )}
        {visible.length ? visible.length + ' of ' + rows.length : 'No matches'} · Up to 50 recent
        events
      </p>
      <ul className="grid min-w-0 gap-1">
        {visible.map((row) => (
          <Message key={row.id} item={row} source={sourceLabel(sourceId(row.appId), data)} />
        ))}
      </ul>
    </>
  )
}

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
  const rows = !busy && query.isSuccess ? query.data : undefined
  const failed = query.isError
  const retry = useRef<HTMLButtonElement>(null)
  const [retrying, setRetrying] = useState(false)
  const focused = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    if (focused.current && !focused.current.isConnected && document.activeElement === document.body)
      retry.current?.focus()
  })
  const denied = query.error instanceof ApiError && [401, 403].includes(query.error.status)
  const caption = busy
    ? query.fetchStatus === 'paused'
      ? 'Waiting for connection…'
      : 'Loading notifications…'
    : failed
      ? !denied && query.data?.length === 0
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
      aria-label="Notifications"
      className={styles.notifications}
      onFocusCapture={(e) => {
        focused.current = e.target
      }}
      onBlurCapture={(e) => {
        if (e.relatedTarget) focused.current = null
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
      {!!rows?.length && (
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

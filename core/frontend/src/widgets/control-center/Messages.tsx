import { useId, useState } from 'react'

import { type useApplicationRegistry, useRegistryBlock } from '@/entities/application'
import type { Notification } from '@/entities/notification'
import { formatTimestamp } from '@/shared/lib'
import { PillButton, SelectField, TextField } from '@/shared/ui'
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
function Message({
  item,
  source,
  full,
  toggle,
}: {
  item: Notification
  source: string
  full: boolean
  toggle: () => void
}) {
  const messageId = useId()
  const characters = Array.from(item.message)
  const blank = !item.message.trim()
  const long = !blank && (characters.length > 110 || item.message.split('\n').length > 3)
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
          data-notice={item.id}
          onClick={toggle}
        >
          {full ? 'Show less' : 'Full message'}
        </PillButton>
      )}
      <p id={messageId} dir="auto" className={full ? 'whitespace-pre-wrap' : ''}>
        {blank ? (
          <em>No message text</em>
        ) : long && !full ? (
          characters.slice(0, 105).join('').split('\n').slice(0, 3).join(' ') + '…'
        ) : (
          item.message
        )}
      </p>
    </li>
  )
}

export function Messages({ rows, registry }: { rows?: Notification[]; registry: Registry }) {
  const [term, search] = useState('')
  const [source, filter] = useState('')
  const blocked = useRegistryBlock()
  const [expanded, setExpanded] = useState<number[]>([])
  if (!rows) return null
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
          data-notice="source"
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
          data-notice="search"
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
          <Message
            full={expanded.includes(row.id)}
            toggle={() =>
              setExpanded((ids) =>
                ids.includes(row.id) ? ids.filter((id) => id !== row.id) : [...ids, row.id],
              )
            }
            key={row.id}
            item={row}
            source={sourceLabel(sourceId(row.appId), data)}
          />
        ))}
      </ul>
    </>
  )
}

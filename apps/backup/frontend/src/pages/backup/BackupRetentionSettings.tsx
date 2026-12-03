import { Button } from '@usecloud/ui'
import { useId, useState } from 'react'

import type { RetentionPoint } from '@/shared/api'

export function BackupRetentionSettings({
  keepLast,
  points,
  pending,
  save,
}: {
  keepLast: number
  points: RetentionPoint[]
  pending: boolean
  save: (count: number) => Promise<boolean>
}) {
  const id = useId()
  const [count, setCount] = useState(keepLast || 1)
  const [limited, setLimited] = useState(keepLast > 0)
  const [visible, setVisible] = useState(20)
  const eligible = points.filter((point) => !point.keep).length

  return (
    <section
      className="grid gap-4 rounded-2xl bg-surface-container p-4 sm:p-6"
      aria-labelledby={id}
    >
      <h2 className="text-xl font-medium" id={id}>
        Retention preview
      </h2>
      <p>Saving a policy updates this preview. All restore points remain available.</p>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          void save(limited ? count : 0)
        }}
      >
        <label className="grid gap-2">
          Retention policy
          <select
            className="rounded-xl border border-outline bg-surface p-3"
            value={limited ? 'latest' : 'all'}
            disabled={pending}
            onChange={(event) => setLimited(event.target.value === 'latest')}
          >
            <option value="all">Keep all</option>
            <option value="latest">Keep latest</option>
          </select>
        </label>
        {limited && (
          <label className="grid gap-2">
            Restore points to keep
            <input
              className="w-full max-w-48 rounded-xl border border-outline bg-surface p-3"
              type="number"
              min="1"
              max="1000"
              step="1"
              required
              value={Number.isNaN(count) ? '' : count}
              disabled={pending}
              onChange={(event) => setCount(event.target.valueAsNumber)}
            />
          </label>
        )}
        <Button type="submit" disabled={pending || (limited ? count === keepLast : keepLast === 0)}>
          Save retention policy
        </Button>
      </form>
      {points.length === 0 ? (
        <p>No restore points yet.</p>
      ) : (
        <>
          <p>
            Saved policy: {points.length - eligible} kept, {eligible} eligible for removal
          </p>
          <ul className="divide-y divide-outline-variant">
            {points.slice(0, visible).map((point) => (
              <li key={point.snapshot} className="flex flex-wrap justify-between gap-2 py-3">
                <time dateTime={point.time}>{new Date(point.time).toLocaleString()}</time>
                <span>{point.keep ? 'Keep' : 'Eligible for removal'}</span>
              </li>
            ))}
          </ul>
          {visible < points.length && (
            <Button className="w-fit" onClick={() => setVisible(visible + 20)}>
              Show more restore points
            </Button>
          )}
        </>
      )}
    </section>
  )
}

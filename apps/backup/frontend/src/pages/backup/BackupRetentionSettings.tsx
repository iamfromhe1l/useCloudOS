import { Button } from '@usecloud/ui'
import { useId, useState } from 'react'

import { planRoute, request, type RetentionPoint, type RetentionValidation } from '@/shared/api'

import styles from './Workspace.module.css'

export function BackupRetentionSettings({
  keepLast,
  points,
  pending,
  save,
  revision,
  planId,
}: {
  keepLast: number
  points: RetentionPoint[]
  pending: boolean
  save: (count: number) => Promise<boolean>
  revision?: string
  planId: string
}) {
  const id = useId()
  const [count, setCount] = useState(keepLast || 1)
  const [limited, setLimited] = useState(keepLast > 0)
  const [visible, setVisible] = useState(20)
  const [result, setResult] = useState<RetentionValidation>()
  const [validating, setValidating] = useState(false)
  const [validationError, setValidationError] = useState('')
  const current = !validating && revision && result?.revision === revision ? result : undefined
  const missing = new Set(current?.missing)
  async function verify() {
    setValidating(true)
    setResult(undefined)
    setValidationError('')
    try {
      setResult(
        await request<RetentionValidation>(planRoute('check', planId, { retention: '1' }), {}),
      )
    } catch (failure) {
      setValidationError((failure as Error).message)
    } finally {
      setValidating(false)
    }
  }
  const eligible = points.filter((point) => !point.keep).length

  return (
    <section className={styles.panel + ' grid gap-4'} aria-labelledby={id}>
      <h2 className="text-xl font-medium" id={id}>
        Retention preview
      </h2>
      <p>This preview uses Backup history. Saving a policy leaves the repository untouched.</p>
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
            className="rounded-shape-control border border-outline bg-surface p-3"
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
              className="w-full max-w-48 rounded-shape-control border border-outline bg-surface p-3"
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
          <div className="grid gap-2">
            <Button
              className="w-fit"
              disabled={pending || validating || !revision}
              onClick={() => void verify()}
            >
              {validating ? 'Validating retention preview…' : 'Validate retention preview'}
            </Button>
            <p role="status">
              {current
                ? `${points.length - missing.size} present, ${missing.size} missing at the time of validation. Restore readability was not checked.`
                : result
                  ? 'Validation is stale. The preview changed or its current state is unavailable. Validate again.'
                  : validating
                    ? 'Checking snapshot IDs in the repository…'
                    : 'Repository not verified for this preview.'}
            </p>
            {validationError && (
              <p role="alert" className="text-error">
                {validationError}
              </p>
            )}
          </div>
          <ul className="divide-y divide-outline-variant">
            {points.slice(0, visible).map((point) => (
              <li key={point.snapshot} className="flex flex-wrap justify-between gap-2 py-3">
                <time dateTime={point.time}>{new Date(point.time).toLocaleString()}</time>
                <span>{point.keep ? 'Keep' : 'Eligible for removal'}</span>
                {current && (
                  <span className="basis-full text-sm text-on-surface-variant">
                    {missing.has(point.snapshot)
                      ? 'Missing from repository'
                      : 'Present in repository'}
                  </span>
                )}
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

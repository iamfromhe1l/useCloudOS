import { Button, SelectField } from '@usecloud/ui'
import { useLayoutEffect, useRef, useState } from 'react'

import { validCopyPath } from '@/features/restore-copy'
import type { BackupState, Job } from '@/shared/api'

import { parseBackupTime } from './backupTime'
import { compareSnapshots, diffError, type Pair, type Report } from './diffReport'

type Point = { id: string; revision: string; date: string }
const labels = {
  added: 'Added',
  removed: 'Removed',
  changed: 'Changed',
  typeChanged: 'Type changed',
  unchanged: 'Unchanged',
}
const action = 'w-fit max-w-full whitespace-normal @max-[12rem]:px-1'
function results(report: Report) {
  const describe = (kind?: string, size?: number) =>
    kind === 'directory' ? 'Folder' : size === undefined ? '' : size.toLocaleString() + ' B'
  return (
    <div className="grid min-w-0 gap-2">
      <dl className="flex flex-wrap gap-2">
        {(Object.keys(labels) as (keyof typeof labels)[]).map((k) => (
          <div
            className="flex flex-wrap items-center gap-x-2 rounded-shape-control bg-surface px-2 py-1"
            key={k}
          >
            <dt>{labels[k]}</dt>
            <dd className="font-semibold tabular-nums">{report.summary[k]}</dd>
          </div>
        ))}
      </dl>
      {report.changes.length > 0 && (
        <ul aria-label="Snapshot changes" className="grid min-w-0 gap-1">
          {report.changes.map((r) => (
            <li
              key={r.path}
              className="grid min-w-0 gap-1 rounded-shape-control bg-surface p-2 @md:grid-cols-[1fr_auto]"
            >
              <div className="min-w-0">
                <strong className="text-primary">{labels[r.status]}</strong>
                <br />
                <bdi className="whitespace-pre-wrap">{r.path}</bdi>
              </div>
              <span className="self-center text-on-surface-variant tabular-nums">
                {[describe(r.fromKind, r.fromSize), describe(r.toKind, r.toSize)]
                  .filter(Boolean)
                  .join(' → ')}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
function PointLabel({ label, point }: { label: string; point: Point }) {
  return (
    <div className="grid min-w-0 gap-1">
      <strong>
        {label} · {point.date}
      </strong>
      <bdi>{point.id}</bdi>
      <details>
        <summary className="cursor-pointer py-1 text-primary">Revision</summary>
        <code>{point.revision}</code>
      </details>
    </div>
  )
}
function Run({ pair }: { pair: Pair }) {
  const active = useRef<AbortController | null>(null)
  const [result, setResult] = useState<Report | string | null>('')
  useLayoutEffect(
    () => () => {
      active.current?.abort()
      active.current = null
    },
    [],
  )
  async function run() {
    if (active.current) {
      active.current.abort()
      active.current = null
      setResult('Comparison cancelled.')
      return
    }
    const controller = new AbortController()
    active.current = controller
    setResult(null)
    const timer = window.setTimeout(() => {
      if (active.current !== controller) return
      controller.abort()
      active.current = null
      setResult('Comparison timed out.')
    }, 45_000)
    try {
      const report = await compareSnapshots(pair, controller.signal)
      if (active.current === controller) setResult(report)
    } catch (e) {
      if (active.current === controller) setResult(diffError(e))
    } finally {
      window.clearTimeout(timer)
      if (active.current === controller) active.current = null
    }
  }
  return (
    <>
      <Button tone="primary" className={action} onClick={run}>
        {result === null ? 'Cancel' : result ? 'Compare again' : 'Compare'}
      </Button>
      <p role="status" className="empty:hidden">
        {result === null
          ? 'Comparing snapshots…'
          : typeof result === 'string'
            ? result
            : result.changes.length
              ? result.changes.length === 1
                ? '1 change'
                : result.changes.length + ' changes'
              : 'No changes found.'}
      </p>
      {result && typeof result === 'object' && results(result)}
    </>
  )
}
function Chooser({
  plan,
  source,
  to,
  others,
}: {
  plan: string
  source: string
  to: Point
  others: Point[]
}) {
  const [open, setOpen] = useState(false)
  const [id, setId] = useState('')
  const from = others.find((p) => p.id === id)
  return (
    <section
      aria-label="Snapshot comparison"
      className="grid min-w-0 gap-2 text-body-small wrap-anywhere"
    >
      <Button
        className={action}
        aria-expanded={open}
        onClick={() => {
          setOpen(!open)
          setId('')
        }}
      >
        {open ? 'Close comparison' : 'Compare snapshots'}
      </Button>
      {open && (
        <div className="grid min-w-0 gap-3 rounded-shape-panel-inner bg-surface-container p-3 @max-[12rem]:px-1">
          <h3 className="text-title-medium font-semibold">
            Whole folder · <bdi>{source}</bdi>
          </h3>
          <SelectField label="From snapshot" value={id} onChange={(e) => setId(e.target.value)}>
            <option value="">Choose a snapshot</option>
            {others.map((p) => (
              <option key={p.id} value={p.id}>
                {p.date} · {p.id}
              </option>
            ))}
          </SelectField>
          <div className="grid min-w-0 gap-2 @md:grid-cols-2">
            {from && <PointLabel label="From snapshot" point={from} />}
            <PointLabel label="To snapshot" point={to} />
          </div>
          {from && (
            <Run
              key={id}
              pair={{
                plan,
                source,
                from: id,
                fromRevision: from.revision,
                to: to.id,
                toRevision: to.revision,
              }}
            />
          )}
        </div>
      )}
    </section>
  )
}

export function SnapshotDiff({
  plan,
  state,
  snapshots,
  selected,
}: {
  plan: string
  state: BackupState
  snapshots: Job[]
  selected: string
}) {
  const entries = state.entryCopyPoints
  if (
    !plan ||
    typeof state.source !== 'string' ||
    !validCopyPath(state.source) ||
    !Array.isArray(entries)
  )
    return null
  const revisions = new Map<string, string | undefined>()
  for (const e of entries)
    if (e?.snapshot) revisions.set(e.snapshot, revisions.has(e.snapshot) ? undefined : e.revision)
  const ids = snapshots.map((j) => j.snapshot)
  const points: Point[] = []
  for (const job of snapshots) {
    const id = job.snapshot
    if (
      typeof id !== 'string' ||
      !id ||
      job.kind !== 'backup' ||
      job.status !== 'succeeded' ||
      ids.indexOf(id) !== ids.lastIndexOf(id)
    )
      continue
    const revision = revisions.get(id)
    const date = parseBackupTime(job.time)
    if (typeof revision === 'string' && /^[0-9a-f]{64}$/.test(revision) && date)
      points.push({ id, revision, date: date.toLocaleString() })
  }
  const to = points.find((p) => p.id === selected)
  const others = points.filter((p) => p.id !== selected)
  return to && others.length ? (
    <Chooser
      key={JSON.stringify([plan, state.source, selected, points])}
      plan={plan}
      source={state.source}
      to={to}
      others={others}
    />
  ) : null
}

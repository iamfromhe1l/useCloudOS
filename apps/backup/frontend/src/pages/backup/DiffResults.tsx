import { Button } from '@usecloud/ui'

import { RestoreCopy, useCopyEditor, validCopyPath } from '@/features/restore-copy'

import type { Pair, Report } from './diffReport'

type Side = 'from' | 'to'
type Choice = { point: NonNullable<ReturnType<typeof copyVersion>>; side: Side }
export function copyVersion(pair: Pair, row: Report['changes'][number], side: Side) {
  const kind = side === 'from' ? row.fromKind : row.toKind
  const size = side === 'from' ? row.fromSize : row.toSize
  const source = pair.source + '/' + row.path
  if (
    (row.status !== 'changed' && kind !== 'file') ||
    size === undefined ||
    !Number.isSafeInteger(size) ||
    size < 0 ||
    size > 8 * 1024 * 1024 ||
    !validCopyPath(source)
  )
    return
  return {
    plan: pair.plan,
    snapshot: pair[side],
    source,
    file: {
      directory: pair.source,
      entry: row.path,
      size,
      revision: side === 'from' ? pair.fromRevision : pair.toRevision,
    },
  }
}
const labels = {
  added: 'Added',
  removed: 'Removed',
  changed: 'Changed',
  typeChanged: 'Type changed',
  unchanged: 'Unchanged',
}
export function DiffResults({
  report,
  pair,
  times,
}: {
  report: Report
  pair: Pair
  times: Record<Side, string>
}) {
  const { picked, open, close, busy } = useCopyEditor<Choice>()
  const cryptoReady = typeof globalThis.crypto?.subtle?.digest === 'function'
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
      {cryptoReady &&
        report.changes.some((r) => copyVersion(pair, r, 'from') || copyVersion(pair, r, 'to')) && (
          <p className="text-on-surface-variant">
            Choose a version to restore as a copy · Up to 8 MiB
          </p>
        )}
      {report.changes.length > 0 && (
        <ul aria-label="Snapshot changes" className="grid min-w-0 gap-1">
          {report.changes.map((r) => (
            <li
              key={r.path}
              className="grid min-w-0 gap-1 rounded-shape-control bg-surface p-2 @max-[12rem]:px-1 @md:grid-cols-[minmax(0,1fr)_auto]"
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
              {cryptoReady && (
                <div className="col-span-full flex min-w-0 flex-wrap items-center gap-2 empty:hidden">
                  {(['from', 'to'] as const).map((side) => {
                    const point = copyVersion(pair, r, side)
                    if (!point) return null
                    const label = side === 'from' ? 'From' : 'To'
                    return (
                      <Button
                        key={side}
                        disabled={busy}
                        tone="outlined"
                        className="max-w-full whitespace-normal @max-[12rem]:px-1"
                        aria-label={
                          label +
                          ' version · Restore as a copy' +
                          ' · ' +
                          point.snapshot +
                          ' · ' +
                          new Date(times[side]).toLocaleString() +
                          ' · ' +
                          r.path
                        }
                        onClick={(event) => open(event.currentTarget, { point, side })}
                      >
                        {label} version
                      </Button>
                    )
                  })}
                </div>
              )}
              {picked?.point.file?.entry === r.path && (
                <div className="col-span-full min-w-0 @max-[12rem]:-mx-1">
                  <RestoreCopy
                    point={picked.point}
                    time={times[picked.side]}
                    name={(picked.side === 'from' ? 'From' : 'To') + ' · ' + picked.point.snapshot}
                    blocked={!cryptoReady}
                    onClose={close}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

import { PillButton } from '@usecloud/ui'
import { useState } from 'react'

import { type Difference, labels, type Report, type Scope } from './folder-compare'
import { MatchFolder } from './MatchFolder'

function side(kind: Difference['leftKind'], size?: number) {
  if (size === undefined) return 'Absent'
  return kind === 'directory' ? 'Folder' : size.toLocaleString() + ' B'
}

export function ComparisonResults({
  report,
  scope,
  denied,
}: {
  report: Report
  scope: Scope
  denied: () => void
}) {
  const [filter, set] = useState<Difference['status'] | 'all'>('all')
  const { summary: s, differences } = report
  const filters = Object.keys(labels) as Difference['status'][]
  return (
    <>
      <p>Observed during this check. Folders may change.</p>
      <p>
        {s.sameDirectory} matching {s.sameDirectory === 1 ? 'folder' : 'folders'} ·{' '}
        {scope.mode === 'metadata'
          ? s.sameSize + ' same size, content unchecked'
          : s.sameContent + ' same content'}
      </p>
      {differences.length > 0 && (
        <MatchFolder hidden={scope.hidden} denied={denied}>
          {(open) => (
            <>
              <div
                role="group"
                aria-label="Filter differences"
                className="flex min-w-0 flex-wrap gap-1"
              >
                {(['all', ...filters] as const).map((key) => {
                  const n = key === 'all' ? differences.length : s[key]
                  return (
                    n > 0 && (
                      <PillButton
                        key={key}
                        className="max-[360px]:px-1"
                        tone={filter === key ? 'tonal' : 'quiet'}
                        aria-pressed={filter === key}
                        onClick={() => set(key)}
                      >
                        {key === 'all' ? 'All' : labels[key]} · {n}
                      </PillButton>
                    )
                  )
                })}
              </div>
              <ul aria-label="Differences" className="grid min-w-0 gap-2">
                {differences
                  .filter((row) => filter === 'all' || row.status === filter)
                  .map((row) => (
                    <li
                      key={row.path}
                      className="grid min-w-0 gap-1 rounded-shape-row bg-surface p-2 max-[360px]:px-1"
                    >
                      <strong className="text-label-large text-primary">
                        {labels[row.status]}
                      </strong>
                      <bdi className="min-w-0 font-semibold wrap-anywhere whitespace-pre-wrap">
                        {row.path}
                      </bdi>
                      <span className="text-on-surface-variant tabular-nums">
                        Left · {side(row.leftKind, row.leftSize)}
                        <br />
                        Right · {side(row.rightKind, row.rightSize)}
                      </span>
                      {row.leftSize !== undefined &&
                        open(
                          {
                            path: scope.left + '/' + row.path,
                            size: row.leftSize,
                            kind: row.leftKind ?? 'file',
                          },
                          'Left',
                        )}
                      {row.rightSize !== undefined &&
                        open(
                          {
                            path: scope.right + '/' + row.path,
                            size: row.rightSize,
                            kind: row.rightKind ?? 'file',
                          },
                          'Right',
                        )}
                    </li>
                  ))}
              </ul>
            </>
          )}
        </MatchFolder>
      )}
    </>
  )
}

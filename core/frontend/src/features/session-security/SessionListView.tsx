import { StatusChip, TonalSurface } from '@/shared/ui'

import { type SessionList, timing } from './session-list'

function SessionRow({ row, checked }: { row: SessionList['others'][number]; checked: number }) {
  return (
    <li
      className={
        'space-y-2 rounded-shape-panel-inner p-3 text-body-small wrap-anywhere ' +
        (row.current ? 'bg-surface-container-high' : 'bg-surface-container-low')
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        {row.current ? (
          <StatusChip>Current session</StatusChip>
        ) : (
          <span className="text-label-large">Other session</span>
        )}
        <span className="text-label-large font-semibold">{timing(row, checked)}</span>
      </div>
      <dl className="flex flex-wrap gap-x-5 gap-y-2 pt-1">
        <div>
          <dt className="text-on-surface-variant">Listed expiry</dt>
          <dd className="text-body-medium font-semibold">
            {new Date(row.expires).toLocaleString()}
          </dd>
        </div>
        <div>
          <dt className="text-on-surface-variant">Last seen</dt>
          <dd>{new Date(row.seen).toLocaleString()}</dd>
        </div>
        <div>
          <dt className="text-on-surface-variant">Created</dt>
          <dd>{new Date(row.created).toLocaleString()}</dd>
        </div>
      </dl>
    </li>
  )
}

export function SessionListView({ list }: { list: SessionList }) {
  const { current, others, partial, capped, checked } = list
  return (
    <>
      <p className="text-body-medium" role="status">
        Checked {new Date(checked).toLocaleString()} · Other sessions listed: {others.length}
      </p>
      {partial && <p role="alert">Some entries could not be verified. The list is incomplete.</p>}
      {capped && <p>The server lists up to 100 sessions. Older entries may be missing.</p>}
      {!current && (
        <p>
          This browser is not identified in the list. Development sign-in may have no browser
          session.
        </p>
      )}
      {(current || others.length > 0) && (
        <TonalSurface className="p-1">
          <ul aria-label="Sessions at last check" className="space-y-1">
            {current && <SessionRow row={current} checked={checked} />}
            {others.map((row, index) => (
              <SessionRow key={index} row={row} checked={checked} />
            ))}
          </ul>
        </TonalSurface>
      )}
    </>
  )
}

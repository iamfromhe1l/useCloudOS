import { StatusChip, TonalSurface } from '@/shared/ui'

import { type SessionList, timing } from './session-list'

function SessionRow({ row, checked }: { row: SessionList['others'][number]; checked: number }) {
  return (
    <li className="space-y-1 py-3 text-body-small wrap-anywhere">
      <div className="flex flex-wrap items-center gap-2">
        {row.current ? (
          <StatusChip>Current session</StatusChip>
        ) : (
          <span className="text-label-large">Other session</span>
        )}
        <span>{timing(row, checked)}</span>
      </div>
      <p>Last seen {new Date(row.seen).toLocaleString()}</p>
      <p>
        Created {new Date(row.created).toLocaleString()} · Expires{' '}
        {new Date(row.expires).toLocaleString()}
      </p>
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
        <TonalSurface className="py-0">
          <ul aria-label="Sessions at last check" className="divide-y divide-outline-variant">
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

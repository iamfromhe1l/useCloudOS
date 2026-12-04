import type { ReactNode } from 'react'

import { cn } from './lib/cn'

export function OperationHistoryRow({
  children,
  trailing,
  detail,
  className,
}: {
  children: ReactNode
  trailing: ReactNode
  detail?: ReactNode
  className?: string
}) {
  return (
    <li
      className={cn(
        'flex min-w-0 flex-wrap justify-between gap-x-2 gap-y-2 py-3 [overflow-wrap:anywhere]',
        className,
      )}
    >
      <div className="min-w-0">{children}</div>
      <div className="min-w-0">{trailing}</div>
      {detail != null && <div className="min-w-0 basis-full">{detail}</div>}
    </li>
  )
}

import { AppLayout } from '@usecloud/ui'
import type { PropsWithChildren, ReactNode } from 'react'
interface Props extends PropsWithChildren {
  title?: string
  subtitle?: string
  /** Announce subtitle changes (e.g. a result counter) via an accessible status. */
  subtitleLive?: boolean
  leading?: ReactNode
  actions?: ReactNode
  startSidebar?: ReactNode
  split?: boolean
}
/** Interior view only. Core owns outer window identity, bounds and chrome. */
export function AppContent({
  title,
  subtitle,
  subtitleLive,
  leading,
  actions,
  startSidebar,
  split,
  children,
}: Props) {
  return (
    <AppLayout
      bodyLabel="Container content"
      startSidebarLabel="Container navigation"
      startSidebar={startSidebar}
      data-split={split}
      bodyHeader={
        title || subtitle || actions || leading ? (
          <header className="flex min-w-0 flex-wrap items-center gap-3 border-b border-outline-variant pb-2">
            {leading}
            <div className="min-w-0 flex-1">
              {title && (
                <h2 className="text-title-large font-semibold [overflow-wrap:anywhere] break-words">
                  {title}
                </h2>
              )}
              {subtitle && (
                <p
                  role={subtitleLive ? 'status' : undefined}
                  className="text-body-small text-on-surface-variant"
                >
                  {subtitle}
                </p>
              )}
            </div>
            {actions}
          </header>
        ) : undefined
      }
    >
      {children}
    </AppLayout>
  )
}

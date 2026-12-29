import { AppLayout, cn, OverflowText } from '@usecloud/ui'
import type { PropsWithChildren, ReactNode } from 'react'
interface Props extends PropsWithChildren {
  title?: string
  subtitle?: string
  /** Announce subtitle changes (e.g. a result counter) via an accessible status. */
  subtitleLive?: boolean
  leading?: ReactNode
  actions?: ReactNode
  startSidebar?: ReactNode
  navigationSidebar?: ReactNode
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
  navigationSidebar,
  split,
  children,
}: Props) {
  const heading = (
    <header
      className={cn(
        'flex min-w-0 flex-wrap items-center gap-3',
        split !== undefined && 'rounded-shape-panel bg-surface-container p-3',
      )}
    >
      {leading}
      <div
        className={cn(
          'min-w-0 flex-1',
          subtitleLive && 'basis-24',
          split !== undefined && 'basis-32',
        )}
      >
        {title && (
          <h2
            className={cn(
              'font-semibold [overflow-wrap:anywhere] break-words',
              split === undefined ? 'text-title-large' : 'text-headline-small',
            )}
          >
            {title}
          </h2>
        )}
        {subtitle && (
          <p
            role={subtitleLive ? 'status' : undefined}
            className="text-body-small text-on-surface-variant"
          >
            {split !== undefined ? <OverflowText text={subtitle} /> : subtitle}
          </p>
        )}
      </div>
      {actions}
    </header>
  )
  return (
    <AppLayout
      bodyLabel="Container content"
      startSidebarLabel="Container navigation"
      startSidebar={startSidebar}
      navigationSidebar={navigationSidebar}
      navigationSidebarLabel="Container destinations"
      profile={navigationSidebar ? 'inventory-detail' : undefined}
      data-split={split}
      bodyHeader={title || subtitle || actions || leading ? heading : undefined}
    >
      {children}
    </AppLayout>
  )
}

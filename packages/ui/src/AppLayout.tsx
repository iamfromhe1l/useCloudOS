import { Children, type HTMLAttributes, type ReactNode } from 'react'

import styles from './AppLayout.module.css'
import { cn } from './lib/cn'

export interface AppLayoutProps extends HTMLAttributes<HTMLDivElement> {
  header?: ReactNode
  startSidebar?: ReactNode
  bodyHeader?: ReactNode
  bodyFooter?: ReactNode
  endSidebar?: ReactNode
  footer?: ReactNode
  bodyLabel?: string
  startSidebarLabel?: string
  endSidebarLabel?: string
  bodyClassName?: string
  children: ReactNode
}

const hasSlot = (node: ReactNode) => Children.toArray(node).length > 0

function ScrollRegion({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    /* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- A named scroll region must be keyboard reachable even without interactive descendants. */
    <div className={className} role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  )
}

/**
 * Opt-in content grid inside an app-owned React root. Core still owns the
 * outer window. Logical start/end slots mirror with the inherited direction.
 */
export function AppLayout({
  header,
  startSidebar,
  bodyHeader,
  bodyFooter,
  endSidebar,
  footer,
  bodyLabel = 'Application content',
  startSidebarLabel = 'Start sidebar',
  endSidebarLabel = 'End sidebar',
  bodyClassName,
  className,
  children,
  ...props
}: AppLayoutProps) {
  const sidebars =
    hasSlot(startSidebar) && hasSlot(endSidebar)
      ? 'both'
      : hasSlot(startSidebar)
        ? 'start'
        : hasSlot(endSidebar)
          ? 'end'
          : 'none'
  return (
    <div {...props} className={cn(styles.frame, className)}>
      <div className={styles.grid} data-sidebars={sidebars}>
        {hasSlot(header) && <div className={styles.header}>{header}</div>}
        {hasSlot(startSidebar) && (
          <ScrollRegion className={styles.start} label={startSidebarLabel}>
            {startSidebar}
          </ScrollRegion>
        )}
        <div className={styles.central}>
          {hasSlot(bodyHeader) && <div className={styles.bodyHeader}>{bodyHeader}</div>}
          <ScrollRegion className={cn(styles.body, bodyClassName)} label={bodyLabel}>
            {children}
          </ScrollRegion>
          {hasSlot(bodyFooter) && <div className={styles.bodyFooter}>{bodyFooter}</div>}
        </div>
        {hasSlot(endSidebar) && (
          <ScrollRegion className={styles.end} label={endSidebarLabel}>
            {endSidebar}
          </ScrollRegion>
        )}
        {hasSlot(footer) && <div className={styles.footer}>{footer}</div>}
      </div>
    </div>
  )
}

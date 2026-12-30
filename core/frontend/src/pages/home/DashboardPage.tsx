import { useState } from 'react'

import { ResourceSample } from '@/entities/system'
import { useCompactShell, useMediaQuery } from '@/shared/lib'
import { Desktop, DesktopApplications, DesktopGrid } from '@/widgets/desktop'
import {
  ApplicationsWidget,
  DesktopWidget,
  ResourceWidget,
  ServerWidget,
  StorageWidget,
  SystemWidget,
} from '@/widgets/desktop-widgets'

import { HomeOverview } from './HomeOverview'
import styles from './HomeOverview.module.css'

export function DashboardPage() {
  const compact = useCompactShell()
  const wide = useMediaQuery('(min-width: 60rem)')
  const apps = <DesktopApplications key="apps" />
  const overview = <HomeOverview key="overview" />
  const [expanded, setExpanded] = useState(false)
  return (
    <Desktop>
      <h1 className="sr-only">Home</h1>
      <div className={styles.workspace}>
        {wide ? [apps, overview] : [overview, apps]}
        <details
          className={styles.details}
          onToggle={(event) => setExpanded(event.currentTarget.open)}
        >
          <summary>Technical details</summary>
          {expanded && (
            <>
              <DesktopGrid
                server={<ServerWidget />}
                resources={<ResourceWidget />}
                storage={<StorageWidget />}
                docker={<ApplicationsWidget />}
                system={<SystemWidget />}
              />
              {compact ? (
                <DesktopWidget className="mt-3 !h-auto max-[359px]:!p-2">
                  <ResourceSample />
                </DesktopWidget>
              ) : (
                <p className="mt-3 text-body-small text-on-surface-variant">
                  For a CPU &amp; RAM timeline, open System resources in the top bar.
                </p>
              )}
            </>
          )}
        </details>
      </div>
    </Desktop>
  )
}

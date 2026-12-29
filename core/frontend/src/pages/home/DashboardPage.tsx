import { useState } from 'react'

import { useMediaQuery } from '@/shared/lib'
import { Desktop, DesktopApplications, DesktopGrid } from '@/widgets/desktop'
import {
  ApplicationsWidget,
  ResourceWidget,
  ServerWidget,
  StorageWidget,
  SystemWidget,
} from '@/widgets/desktop-widgets'

import { HomeOverview } from './HomeOverview'
import styles from './HomeOverview.module.css'

export function DashboardPage() {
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
            <DesktopGrid
              server={<ServerWidget />}
              resources={<ResourceWidget />}
              storage={<StorageWidget />}
              docker={<ApplicationsWidget />}
              system={<SystemWidget />}
            />
          )}
        </details>
      </div>
    </Desktop>
  )
}

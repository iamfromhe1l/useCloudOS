import { useState } from 'react'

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
  const [expanded, setExpanded] = useState(false)
  return (
    <Desktop>
      <h1 className="sr-only">Home</h1>
      <div className={styles.workspace}>
        <DesktopApplications />
        <HomeOverview />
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

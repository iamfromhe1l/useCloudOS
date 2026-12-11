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
  return (
    <Desktop>
      <h1 className="sr-only">Home</h1>
      <div className={styles.workspace}>
        <DesktopApplications />
        <HomeOverview />
      </div>
      <details className={styles.details}>
        <summary>Technical details</summary>
        <DesktopGrid
          server={<ServerWidget />}
          resources={<ResourceWidget />}
          storage={<StorageWidget />}
          docker={<ApplicationsWidget />}
          system={<SystemWidget />}
        />
      </details>
    </Desktop>
  )
}

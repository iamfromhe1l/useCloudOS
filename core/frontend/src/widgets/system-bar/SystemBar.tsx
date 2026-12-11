import { lazy, type ReactNode, Suspense, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { useApplicationForPath, useApplicationRegistry } from '@/entities/application'
import { useCompactShell } from '@/shared/lib'
import { Icon, Tooltip } from '@/shared/ui'

import styles from './SystemBar.module.css'
import { SystemBarItem, SystemBarSection } from './SystemBarItem'
import { SystemClock } from './SystemClock'
const ResourcePopover = lazy(() =>
  import('./ResourcePopover').then((m) => ({ default: m.ResourcePopover })),
)
const CompactApplicationMenu = lazy(() =>
  import('./CompactApplicationMenu').then((m) => ({ default: m.CompactApplicationMenu })),
)
export function SystemBar({ controlCenter }: { controlCenter: ReactNode }) {
  const compact = useCompactShell()
  const { pathname } = useLocation()
  const app = useApplicationForPath(pathname)
  const registry = useApplicationRegistry()
  const [resourcesRequested, setResourcesRequested] = useState(false)
  const confirmedRegistry = registry.isError ? undefined : registry.data
  const registryStatus = confirmedRegistry
    ? 'Installed applications: ' + confirmedRegistry.applications.length
    : 'Installed applications unavailable'
  return (
    <header className={styles.bar} aria-label="System bar">
      <SystemBarSection>
        <Tooltip label="Home · useCloudOS">
          <Link to="/" className={styles.launcher} aria-label="Open Home">
            <Icon name="cloud" className="size-5" />
          </Link>
        </Tooltip>
        {compact ? (
          <Suspense
            fallback={
              <button
                className={styles.compactAppTrigger}
                aria-label="Applications"
                disabled
                aria-busy="true"
              >
                <Icon name="apps" className="size-5" />
              </button>
            }
          >
            <CompactApplicationMenu />
          </Suspense>
        ) : (
          <SystemBarItem>
            <span className={styles.app}>{app.name}</span>
            <span className={styles.identity}>useCloudOS</span>
          </SystemBarItem>
        )}
      </SystemBarSection>
      <SystemClock />
      <SystemBarSection>
        <ResourceModule requested={resourcesRequested} request={() => setResourcesRequested(true)}>
          <Icon name="memory" className="size-4" />
        </ResourceModule>
        <div className={styles.docker}>
          <Tooltip label={registryStatus}>
            <span className={styles.status} role="img" aria-label={registryStatus}>
              <Icon name="apps" className="size-4" />
              <span className={styles.dot} data-online={!!confirmedRegistry} />
            </span>
          </Tooltip>
        </div>
        {controlCenter}
      </SystemBarSection>
    </header>
  )
}
function ResourceModule({
  requested,
  request,
  children,
}: {
  requested: boolean
  request: () => void
  children: ReactNode
}) {
  const trigger = (
    <button className={styles.metrics} aria-label="System resources" onClick={request}>
      {children}
    </button>
  )
  return requested ? (
    <Suspense fallback={trigger}>
      <ResourcePopover>{children}</ResourcePopover>
    </Suspense>
  ) : (
    trigger
  )
}

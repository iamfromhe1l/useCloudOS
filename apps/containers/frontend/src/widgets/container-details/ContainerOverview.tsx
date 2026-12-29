import type { ContainerDetails } from '@/entities/container'
import { formatTimestamp } from '@/shared/lib'
import { EmptyState, Icon, InfoRow, TonalSurface } from '@/shared/ui'

import styles from './ContainerDetails.module.css'
export function ContainerOverview({ container }: { container: ContainerDetails }) {
  return (
    <section aria-label="Container overview">
      <dl className={styles.activity}>
        <div>
          <dt>Restarts</dt>
          <dd>
            {Number.isSafeInteger(container.restart_count) && container.restart_count >= 0
              ? container.restart_count
              : 'Unknown'}
          </dd>
        </div>
        <div>
          <dt>Port mappings</dt>
          <dd>{container.ports.length}</dd>
        </div>
      </dl>
      <div className={styles.overview}>
        <div className={styles.overviewGroup}>
          <h3 className="mb-3 text-title-medium font-semibold">Activity</h3>
          <dl>
            <InfoRow label="Created" value={formatTimestamp(container.created_at)} />
            <InfoRow label="Last started" value={formatTimestamp(container.started_at)} />
          </dl>
        </div>
        <div className={styles.overviewGroup}>
          <details>
            <summary className={styles.disclosure}>Technical details</summary>
            <dl>
              <InfoRow label="Image" value={container.image} mono />
              <InfoRow label="Container ID" value={container.id} mono />
            </dl>
          </details>
        </div>
      </div>
    </section>
  )
}
export function ContainerPorts({ container }: { container: ContainerDetails }) {
  if (!container.ports.length) return <EmptyState title="No published ports" />
  return (
    <TonalSurface>
      <ul className={styles.ports}>
        {container.ports.map((port, index) => (
          <li key={index}>
            <span>Host</span>
            <code>{port.host_port || '—'}</code>
            <Icon name="arrowBack" className="size-4 rotate-180" />
            <span>Container</span>
            <code>
              {port.container_port}/{port.protocol}
            </code>
          </li>
        ))}
      </ul>
    </TonalSurface>
  )
}

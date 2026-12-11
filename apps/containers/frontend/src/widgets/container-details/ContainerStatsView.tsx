import { useContainerStats } from '@/entities/container'
import { formatBytes, formatPercentage } from '@/shared/lib'
import { ErrorState, LoadingState } from '@/shared/ui'

import styles from './ContainerDetails.module.css'

export function ContainerStatsView({ id }: { id: string }) {
  const query = useContainerStats(id)
  if (query.isPending) return <LoadingState />
  if (query.isError) return <ErrorState message="Failed to load container stats." />
  const stats = query.data
  const metrics = [
    { label: 'CPU', value: formatPercentage(stats.cpu_percent), progress: stats.cpu_percent },
    {
      label: 'Memory',
      value: formatBytes(stats.memory.used_bytes),
      detail: 'of ' + formatBytes(stats.memory.limit_bytes),
      progress: stats.memory.usage_percent,
    },
    {
      label: 'Network',
      value: formatBytes(stats.network.rx_bytes) + ' ↓',
      detail: formatBytes(stats.network.tx_bytes) + ' ↑',
    },
    {
      label: 'Block I/O',
      value: formatBytes(stats.block_io.read_bytes) + ' read',
      detail: formatBytes(stats.block_io.write_bytes) + ' written',
    },
  ]
  return (
    <section aria-label="Container stats">
      <dl className={styles.metrics}>
        {metrics.map(({ label, value, detail, progress }) => (
          <div className={styles.metric} key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
            {detail && <dd className={styles.metricDetail}>{detail}</dd>}
            {typeof progress === 'number' && Number.isFinite(progress) && (
              <progress aria-label={label} max={100} value={Math.min(100, Math.max(0, progress))} />
            )}
          </div>
        ))}
      </dl>
    </section>
  )
}

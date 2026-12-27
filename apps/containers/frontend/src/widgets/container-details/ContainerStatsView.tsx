import { useContainerStats } from '@/entities/container'
import { formatBytes, formatPercentage } from '@/shared/lib'
import { ErrorState, LoadingState, MetricWidget, RetryAction } from '@/shared/ui'

import styles from './ContainerDetails.module.css'
import { ReadingStatus } from './ReadingStatus'

export function ContainerStatsView({ id }: { id: string }) {
  const query = useContainerStats(id)
  if (query.isPaused && !query.data) return <p role="status">Offline. Stats unavailable.</p>
  if (query.isPending) return <LoadingState />
  if (!query.data)
    return (
      <ErrorState
        action={<RetryAction onRetry={() => void query.refetch()} />}
        message="Failed to load container stats."
      />
    )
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
    <>
      {' '}
      <ReadingStatus label="stats" query={query} />{' '}
      <section aria-label="Container stats" className={styles.metrics}>
        {metrics.map(({ label, value, detail, progress }) => (
          <MetricWidget
            key={label}
            variant="compact"
            label={label}
            value={value}
            detail={detail}
            progress={progress}
          />
        ))}
      </section>
    </>
  )
}

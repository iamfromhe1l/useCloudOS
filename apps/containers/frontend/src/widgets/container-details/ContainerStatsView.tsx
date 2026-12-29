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
  const cpu =
    Number.isFinite(stats.cpu_percent) && stats.cpu_percent >= 0 ? stats.cpu_percent : undefined
  const memory = stats.memory
  const limitKnown = Number.isFinite(memory?.limit_bytes) && memory?.limit_bytes > 0
  const memoryProgress =
    limitKnown &&
    Number.isFinite(memory.used_bytes) &&
    memory.used_bytes >= 0 &&
    Number.isFinite(memory.usage_percent) &&
    memory.usage_percent >= 0
      ? memory.usage_percent
      : undefined
  const metrics = [
    {
      label: 'CPU',
      value: cpu === undefined ? 'Not available' : formatPercentage(cpu),
      progress: cpu,
    },
    {
      label: 'Memory',
      value: formatBytes(memory?.used_bytes),
      detail: limitKnown ? 'of ' + formatBytes(memory.limit_bytes) : 'Limit unknown',
      progress: memoryProgress,
    },
    {
      label: 'Network',
      value: formatBytes(stats.network?.rx_bytes) + ' ↓',
      detail: formatBytes(stats.network?.tx_bytes) + ' ↑',
    },
    {
      label: 'Block I/O',
      value: formatBytes(stats.block_io?.read_bytes) + ' read',
      detail: formatBytes(stats.block_io?.write_bytes) + ' written',
    },
  ]
  return (
    <>
      <ReadingStatus label="stats" query={query} />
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

import { useFilesystems } from '@/entities/storage'
import { useSystemInfo } from '@/entities/system'
import { formatBytes } from '@/shared/lib'
import { Icon } from '@/shared/ui'

import styles from './HomeOverview.module.css'

export function HomeOverview() {
  const server = useSystemInfo()
  const storage = useFilesystems()
  const disk = storage.data?.filesystems.find((item) => item.mount_point === '/data')
  const valid =
    disk &&
    Number.isFinite(disk.available_bytes) &&
    Number.isFinite(disk.total_bytes) &&
    disk.total_bytes > 0 &&
    disk.available_bytes >= 0 &&
    disk.available_bytes <= disk.total_bytes

  return (
    <section aria-labelledby="home-overview" className={styles.overview}>
      <h2 id="home-overview">Your cloud</h2>
      <div className={styles.cards}>
        <div className={styles.card}>
          <Icon name="cloud" className="size-6 shrink-0" />
          <div>
            <h3>Server</h3>
            <p>
              {server.isError
                ? 'Server status unavailable'
                : server.isPending
                  ? 'Checking server…'
                  : 'Server responding'}
            </p>
            <small>
              {server.isError
                ? 'Could not refresh server information.'
                : 'Based on system information.'}
            </small>
          </div>
        </div>
        <div className={styles.card}>
          <Icon name="hardDrive" className="size-6 shrink-0" />
          <div>
            <h3>Data storage</h3>
            <p>
              {storage.isError
                ? 'Storage unavailable'
                : storage.isPending
                  ? 'Checking storage…'
                  : valid
                    ? formatBytes(disk.available_bytes) + ' available'
                    : 'Data space unknown'}
            </p>
            <small>
              {!storage.isError && !storage.isPending && valid
                ? 'Of ' + formatBytes(disk.total_bytes) + ' reported at /data'
                : 'No confirmed current capacity for /data.'}
            </small>
          </div>
        </div>
      </div>
    </section>
  )
}

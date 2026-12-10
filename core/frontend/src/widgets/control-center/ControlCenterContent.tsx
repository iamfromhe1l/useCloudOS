import { useNavigate } from 'react-router-dom'

import { useApplicationRegistry } from '@/entities/application'
import { useNotifications } from '@/entities/notification'
import { useFilesystems } from '@/entities/storage'
import { useSystemInfo } from '@/entities/system'
import { useTheme } from '@/shared/config/theme'
import { formatBytes, formatPercentage } from '@/shared/lib'
import { Icon, InfoRow, QuickSettingTile, StatusChip } from '@/shared/ui'

import styles from './ControlCenter.module.css'
import { StatusRetry } from './StatusRetry'
export function ControlCenterContent({ close = () => {} }: { close?: () => void }) {
  const navigate = useNavigate()
  const system = useSystemInfo()
  const notifications = useNotifications()
  const registry = useApplicationRegistry()
  const storage = useFilesystems()
  const { resolvedMode, setMode } = useTheme()
  const disk = storage.data?.filesystems.find((item) => item.mount_point === '/')
  const count = registry.data?.applications.length
  const applicationDescription = registry.isPending
    ? 'Checking applications…'
    : registry.isError
      ? count === undefined
        ? 'Application registry unavailable'
        : 'Last known: ' + count + ' installed'
      : count === undefined
        ? 'Application count unknown'
        : count + ' installed'
  const validDisk =
    disk &&
    Number.isFinite(disk.total_bytes) &&
    disk.total_bytes > 0 &&
    Number.isFinite(disk.available_bytes) &&
    disk.available_bytes >= 0 &&
    disk.available_bytes <= disk.total_bytes &&
    Number.isFinite(disk.usage_percent) &&
    disk.usage_percent >= 0 &&
    disk.usage_percent <= 100
  const capacity = validDisk
    ? formatBytes(disk.available_bytes) +
      ' free · ' +
      formatPercentage(disk.usage_percent) +
      ' used'
    : undefined
  const storageDescription = storage.isPending
    ? 'Checking system storage…'
    : storage.isError
      ? capacity
        ? 'Last known: ' + capacity
        : 'System storage unavailable'
      : (capacity ?? 'System storage not reported')
  const status = system.isPending ? 'Checking' : system.isError ? 'Unknown' : 'Responding'
  return (
    <>
      <div className={styles.identity}>
        <span className={styles.orb}>
          <Icon name="cloud" className="size-6" />
        </span>
        <div className={styles.device}>
          <p title={system.data?.hostname}>
            {system.data && system.isError
              ? 'Last known: ' + system.data.hostname
              : (system.data?.hostname ?? 'useCloudOS')}
          </p>
          <small>
            {system.data
              ? (system.isError ? 'Last known: ' : '') +
                system.data.os.name +
                ' ' +
                system.data.os.version
              : 'Personal cloud system'}
          </small>
          {system.isError && <small role="status">System information unavailable</small>}
          <StatusRetry
            label="Retry system information"
            failed={system.isError}
            fetching={system.isFetching}
            retry={() => void system.refetch()}
          />
        </div>
        <span role="status" className="shrink-0">
          <StatusChip tone={system.isError ? 'warning' : system.isPending ? 'neutral' : 'success'}>
            {status}
          </StatusChip>
        </span>
      </div>
      <section>
        <h2 className={styles.sectionTitle}>Quick controls</h2>
        <div className={styles.quick}>
          <QuickSettingTile
            icon="palette"
            label="Theme"
            detail={resolvedMode}
            active
            onClick={() => setMode(resolvedMode === 'dark' ? 'light' : 'dark')}
          />
          <QuickSettingTile
            icon="settings"
            label="Settings"
            detail="Personalize your cloud"
            onClick={() => {
              close()
              navigate('/settings')
            }}
          />
        </div>
      </section>
      <section>
        <h2 className={styles.sectionTitle}>Status</h2>
        <dl className={styles.status}>
          <InfoRow
            label="Applications"
            value={
              <>
                <p role="status">{applicationDescription}</p>
                <StatusRetry
                  label="Retry applications"
                  failed={registry.isError}
                  fetching={registry.isFetching}
                  retry={() => void registry.refetch()}
                />
              </>
            }
          />
          <InfoRow
            label="System storage (/)"
            value={
              <>
                <p role="status">{storageDescription}</p>
                <StatusRetry
                  label="Retry system storage"
                  failed={storage.isError || (!storage.isPending && !validDisk)}
                  fetching={storage.isFetching}
                  retry={() => void storage.refetch()}
                />
              </>
            }
          />
        </dl>
      </section>
      <section className={styles.notifications}>
        <div>
          <h2>Notifications</h2>
          {notifications.isPending && <p role="status">Loading notifications…</p>}
          {notifications.isError && (
            <p role="status">
              {notifications.data && notifications.data.notifications.length > 0
                ? 'Notifications unavailable. Last known events below.'
                : notifications.data
                  ? 'Notifications unavailable. Last known: no recent system events.'
                  : 'Notifications unavailable.'}
            </p>
          )}
          {notifications.isSuccess && notifications.data.notifications.length === 0 && (
            <p>No recent system events</p>
          )}
          <ul className="space-y-2 [overflow-wrap:anywhere]">
            {notifications.data?.notifications.map((notification) => (
              <li key={notification.id}>{notification.message}</li>
            ))}
          </ul>
          <StatusRetry
            label="Retry notifications"
            failed={notifications.isError}
            fetching={notifications.isFetching}
            retry={() => void notifications.refetch()}
          />
        </div>
        <Icon name="notifications" className="size-5" />
      </section>
    </>
  )
}

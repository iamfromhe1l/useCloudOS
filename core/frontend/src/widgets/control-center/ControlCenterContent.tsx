import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { useApplicationRegistry } from '@/entities/application'
import { useNotifications } from '@/entities/notification'
import { useFilesystems } from '@/entities/storage'
import { useSystemInfo } from '@/entities/system'
import { HouseholdCommandSearch } from '@/features/household-helper'
import { InstallShell } from '@/features/install-shell'
import { useTheme } from '@/shared/config/theme'
import { formatBytes, formatPercentage } from '@/shared/lib'
import { Icon, InfoRow, QuickSettingTile, StatusChip } from '@/shared/ui'

import styles from './ControlCenter.module.css'
import { activeRead } from './read-status'
import { StatusRetry } from './StatusRetry'
export function ControlCenterContent({ close = () => {} }: { close?: () => void }) {
  const navigate = useNavigate()
  const [helperOpen, setHelperOpen] = useState(false)
  const system = useSystemInfo()
  const notifications = useNotifications()
  const registry = useApplicationRegistry()
  const storage = useFilesystems()
  const { resolvedMode, setMode } = useTheme()
  const disk = storage.data?.filesystems.find((item) => item.mount_point === '/')
  const dataDisk =
    storage.isSuccess && storage.fetchStatus === 'idle'
      ? storage.data.filesystems.find((item) => item.mount_point === '/data')
      : undefined
  const availableBytes =
    dataDisk &&
    Number.isFinite(dataDisk.total_bytes) &&
    dataDisk.total_bytes > 0 &&
    Number.isFinite(dataDisk.available_bytes) &&
    dataDisk.available_bytes >= 0 &&
    dataDisk.available_bytes <= dataDisk.total_bytes
      ? dataDisk.available_bytes
      : undefined
  const count = registry.data?.applications.length
  const installedCount = count === undefined ? undefined : count + ' installed'
  const applicationDescription =
    activeRead(registry, 'Checking applications…', installedCount) ??
    (registry.isError
      ? installedCount === undefined
        ? 'Application registry unavailable'
        : 'Last known: ' + installedCount
      : (installedCount ?? 'Application count unknown'))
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
  const storageDescription =
    activeRead(storage, 'Checking system storage…', capacity) ??
    (storage.isError
      ? capacity
        ? 'Last known: ' + capacity
        : 'System storage unavailable'
      : (capacity ?? 'System storage not reported'))
  const systemReading = activeRead(system, 'Checking')
  const systemUnconfirmed = !!systemReading || system.isError
  const status =
    system.fetchStatus === 'paused'
      ? 'Waiting'
      : (systemReading ?? (system.isError ? 'Unknown' : 'Responding'))
  const previousEvents = notifications.data?.notifications.length
  const notificationReading = activeRead(
    notifications,
    'Loading notifications…',
    previousEvents === undefined
      ? undefined
      : previousEvents > 0
        ? 'events below.'
        : 'no recent system events.',
  )
  return (
    <>
      <div className={styles.identity}>
        <span className={styles.orb}>
          <Icon name="cloud" className="size-6" />
        </span>
        <div className={styles.device}>
          <p title={system.data?.hostname}>
            {system.data && systemUnconfirmed
              ? 'Last known: ' + system.data.hostname
              : (system.data?.hostname ?? 'useCloudOS')}
          </p>
          <small>
            {system.data
              ? (systemUnconfirmed ? 'Last known: ' : '') +
                system.data.os.name +
                ' ' +
                system.data.os.version
              : 'Personal cloud system'}
          </small>
          {!systemReading && system.isError && (
            <small role="status">System information unavailable</small>
          )}
          <StatusRetry
            label="Retry system information"
            failed={system.isError}
            fetching={system.isFetching}
            paused={system.fetchStatus === 'paused'}
            retry={() => void system.refetch()}
          />
        </div>
        <span role="status" className="shrink-0">
          <StatusChip tone={systemReading ? 'neutral' : system.isError ? 'warning' : 'success'}>
            {status}
          </StatusChip>
        </span>
      </div>
      <InstallShell />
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
                  paused={registry.fetchStatus === 'paused'}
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
                  paused={storage.fetchStatus === 'paused'}
                  retry={() => void storage.refetch()}
                />
              </>
            }
          />
        </dl>
      </section>
      <details
        className="mt-4 rounded-shape-panel bg-surface-container-high p-3"
        onToggle={(event) => setHelperOpen(event.currentTarget.open)}
      >
        <summary className="min-h-11 cursor-pointer content-center text-title-medium font-semibold focus-visible:outline-2 focus-visible:outline-focus-ring">
          Household command search
        </summary>
        {helperOpen && (
          <HouseholdCommandSearch
            availableBytes={availableBytes}
            applications={
              registry.isSuccess && registry.fetchStatus === 'idle'
                ? registry.data.applications
                : undefined
            }
            close={close}
          />
        )}
      </details>
      <section className={styles.notifications}>
        <div>
          <h2>Notifications</h2>
          {notificationReading && <p role="status">{notificationReading}</p>}
          {!notificationReading && notifications.isError && (
            <p role="status">
              {notifications.data && notifications.data.notifications.length > 0
                ? 'Notifications unavailable. Last known events below.'
                : notifications.data
                  ? 'Notifications unavailable. Last known: no recent system events.'
                  : 'Notifications unavailable.'}
            </p>
          )}
          {!notificationReading &&
            notifications.isSuccess &&
            notifications.data.notifications.length === 0 && <p>No recent system events</p>}
          <ul className="space-y-2 [overflow-wrap:anywhere]">
            {notifications.data?.notifications.map((notification) => (
              <li key={notification.id}>{notification.message}</li>
            ))}
          </ul>
          <StatusRetry
            label="Retry notifications"
            failed={notifications.isError}
            fetching={notifications.isFetching}
            paused={notifications.fetchStatus === 'paused'}
            retry={() => void notifications.refetch()}
          />
        </div>
        <Icon name="notifications" className="size-5" />
      </section>
    </>
  )
}

import { useQuery } from '@tanstack/react-query'
import { useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router-dom'

import { AppIcon, useApplicationRegistry, useApplications } from '@/entities/application'
import { useFilesystems } from '@/entities/storage'
import { useSystemInfo } from '@/entities/system'
import {
  appState,
  dataMountWarning,
  NasSetup,
  setupNeeded,
  storageHint,
} from '@/features/nas-setup'
import { request } from '@/shared/api'
import { formatBytes, useConfirmedRead } from '@/shared/lib'
import { ActionGroup, buttonClassName, ExpressiveSurface, Icon } from '@/shared/ui'
import { QueryRetry } from '@/widgets/desktop'

import { CapacityMeter } from './CapacityMeter'
import { FilesPrompt } from './FilesPrompt'
import { HomeAttention } from './HomeAttention'
import styles from './HomeOverview.module.css'
import { HouseholdArchive } from './HouseholdArchive'

export function HomeOverview() {
  const heading = useRef<HTMLHeadingElement>(null)
  const registry = useApplicationRegistry()
  const confirmed = useConfirmedRead(registry)
  const session = useQuery({
    queryKey: ['session'],
    enabled: false,
    queryFn: () => request<{ id: string; role: string }>('/api/v1/session'),
  })
  const admin = session.isSuccess && session.fetchStatus === 'idle' && session.data.role === 'admin'
  const showSetup = admin && setupNeeded(registry.data?.applications)
  const files = registry.data?.applications.find((app) => app.manifest.metadata.id === 'files')
  const filesReady = confirmed && files?.status === 'running'
  const retryFocus = useRef<HTMLButtonElement | null>(null)
  const prompt = { registry, confirmed, installed: !!files, retryFocus }
  const guidanceFocus = useRef<HTMLAnchorElement | null>(null)
  useLayoutEffect(() => {
    const previous = guidanceFocus.current
    if (!previous || previous.isConnected) return
    guidanceFocus.current = null
    if (document.activeElement === document.body) heading.current?.focus()
  })
  const archiveSummary = useRef<HTMLElement>(null)
  const filesLink = useRef<HTMLAnchorElement>(null)
  useLayoutEffect(() => {
    const previous = retryFocus.current
    if (!previous || previous.isConnected) return
    retryFocus.current = null
    if (document.activeElement !== document.body) return
    if (!filesReady) return heading.current?.focus()
    const summary = archiveSummary.current
    if (summary?.closest('details')?.open) summary.focus()
    else (filesLink.current ?? heading.current)?.focus()
  })
  const applications = useApplications()
  const filesShortcut = applications.find(
    (app) => app.id === 'files' && app.installed?.status === 'running',
  )
  const shortcuts = applications.filter(
    (app) =>
      app.installed?.status === 'running' &&
      app.route &&
      confirmed &&
      (app.id === 'files' || app.id === 'backup') &&
      appState(registry.data?.applications ?? [], app.id) === 'running',
  )
  const server = useSystemInfo()
  const storage = useFilesystems()
  const storageCurrent = useConfirmedRead(storage)
  const disk = storage.data?.filesystems.find((item) => item.mount_point === '/data')
  const mountWarning = dataMountWarning(disk, storageCurrent)
  const valid =
    disk &&
    Number.isFinite(disk.available_bytes) &&
    Number.isFinite(disk.total_bytes) &&
    disk.total_bytes > 0 &&
    disk.available_bytes >= 0 &&
    disk.available_bytes <= disk.total_bytes

  const validUsed =
    valid &&
    Number.isFinite(disk.used_bytes) &&
    disk.used_bytes >= 0 &&
    disk.used_bytes <= disk.total_bytes
  return (
    <section aria-labelledby="home-overview" className={styles.overview}>
      <h2 id="home-overview" ref={heading} tabIndex={-1}>
        Your cloud <span>at home</span>
      </h2>
      <div className={styles.cards}>
        <ExpressiveSurface
          shape="hero"
          tone={valid && storageCurrent ? 'primary' : 'neutral'}
          className={styles.storageCard}
        >
          <div>
            <h3>Data storage</h3>
            <p role="status">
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
                ? formatBytes(disk.total_bytes) + ' total'
                : 'No confirmed current capacity for /data.'}
            </small>
            <QueryRetry
              label="Retry storage"
              failed={storage.isError}
              fetching={storage.isFetching}
              retry={() => void storage.refetch()}
            />
          </div>
          {valid && !storage.isError && !storage.isPending && (
            <CapacityMeter available={disk.available_bytes} total={disk.total_bytes} />
          )}
        </ExpressiveSurface>
        <ExpressiveSurface
          shape="callout"
          tone={server.isSuccess ? 'tertiary' : 'neutral'}
          className={styles.serverCard}
        >
          <Icon name="cloud" className="size-6 shrink-0" />
          <div>
            <h3>Server</h3>
            <p role="status">
              {server.isError
                ? 'Server status unavailable'
                : server.isPending
                  ? 'Checking server…'
                  : 'Server responding'}
            </p>
            {server.isSuccess && server.data.hostname && <small>{server.data.hostname}</small>}
            {server.isError && <small>Could not refresh server information.</small>}
            <QueryRetry
              label="Retry server"
              failed={server.isError}
              fetching={server.isFetching}
              retry={() => void server.refetch()}
            />
          </div>
        </ExpressiveSurface>
        {validUsed && !storage.isError && !storage.isPending && (
          <ExpressiveSurface shape="callout" tone="neutral" className={styles.usageCard}>
            <Icon name="hardDrive" className="size-8" />
            <div>
              <h3>Used space</h3>
              <p>{formatBytes(disk.used_bytes)}</p>
              <small>Of {formatBytes(disk.total_bytes)} total</small>
            </div>
            <div className={styles.usageTrack} aria-hidden="true">
              <span style={{ width: (100 * disk.used_bytes) / disk.total_bytes + '%' }} />
            </div>
          </ExpressiveSurface>
        )}
      </div>
      {showSetup && registry.data && (
        <NasSetup
          apps={registry.data.applications}
          current={confirmed}
          focus={guidanceFocus}
          storage={storageHint(disk, storageCurrent, !!valid)}
          feedback={!filesReady && <FilesPrompt {...prompt} insideSetup />}
        />
      )}
      <HomeAttention
        readOnly={mountWarning === 'read-only' && !showSetup}
        fallback={heading}
        availableFraction={
          valid && storage.isSuccess && storage.fetchStatus === 'idle'
            ? disk.available_bytes / disk.total_bytes
            : undefined
        }
      />
      {!showSetup && !filesReady && <FilesPrompt {...prompt} />}
      <HouseholdArchive
        mountWarning={mountWarning}
        fallback={heading}
        summary={archiveSummary}
        confirmed={confirmed}
        route={filesShortcut?.route}
        permissions={files?.effectivePermissions ?? files?.grants}
      />
      {shortcuts.length > 0 && (
        <nav aria-label="App shortcuts" className={styles.shortcuts}>
          <ActionGroup aria-label="Quick actions" className={styles.actionGroup}>
            {shortcuts.map((app) => (
              <Link
                key={app.id}
                data-shortcut={app.id}
                onFocus={(event) => {
                  guidanceFocus.current = event.currentTarget
                }}
                onBlur={() => {
                  guidanceFocus.current = null
                }}
                to={app.route!}
                ref={app.id === 'files' ? filesLink : undefined}
                aria-label={app.id === 'files' ? 'Browse files' : 'Open Backup'}
                aria-describedby={'home-shortcut-' + app.id}
                className={buttonClassName({
                  tone: 'quiet',
                  shape: 'control',
                  className: styles.shortcut,
                })}
              >
                <AppIcon application={app} size="list" />
                <span className={styles.shortcutCopy}>
                  <span className={styles.shortcutLabel}>
                    {app.id === 'files' ? 'Browse files' : 'Open Backup'}
                  </span>
                  <span id={'home-shortcut-' + app.id} className={styles.shortcutDescription}>
                    {app.id === 'files' ? 'Documents and folders' : 'Plans and recovery options'}
                  </span>
                </span>
                <Icon name="chevronRight" className={styles.shortcutArrow} />
              </Link>
            ))}
          </ActionGroup>
        </nav>
      )}
    </section>
  )
}

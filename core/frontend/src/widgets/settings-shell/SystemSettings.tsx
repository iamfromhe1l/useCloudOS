import { useEffect, useRef, useState } from 'react'

import { useCoreBuildVersion, useSystemInfo } from '@/entities/system'
import { useTheme } from '@/shared/config/theme'
import {
  EmptyState,
  ErrorState,
  ExpressiveSurface,
  InfoRow,
  LoadingState,
  PillButton,
  SettingsSection,
  StatusChip,
} from '@/shared/ui'
import { Switch } from '@/shared/ui/selection'

import { BuildInfoCopy } from './BuildInfoCopy'
import { CoreUpdateSettings } from './CoreUpdateSettings'
import { buildReading } from './DiagnosticSummary'
import { PowerEvidence } from './PowerEvidence'
import { SettingRow } from './SettingRow'
import styles from './Settings.module.css'
export function ComingLater({ title }: { title: string }) {
  return <EmptyState title={title} message="Coming later. This capability is not enabled yet." />
}
const DEVELOPER_VISIBILITY_KEY = 'usecloudos-settings-developer-visibility'

function readDeveloperVisibility() {
  try {
    return window.localStorage.getItem(DEVELOPER_VISIBILITY_KEY) === 'true'
  } catch {
    return false
  }
}

export function SystemSettings({ adminId }: { adminId?: string | undefined } = {}) {
  const [developerVisibility, setDeveloperVisibility] = useState(readDeveloperVisibility)
  function changeDeveloperVisibility(enabled: boolean) {
    setDeveloperVisibility(enabled)
    try {
      window.localStorage.setItem(DEVELOPER_VISIBILITY_KEY, String(enabled))
    } catch {
      // This view can still change when browser storage is unavailable.
    }
  }
  const query = useSystemInfo()
  const system = query.data
  const paused = query.fetchStatus === 'paused'
  const busy = query.isFetching || query.isPending || paused
  return (
    <div className="min-w-0 space-y-3">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="text-title-large">Device information</h2>
        <PillButton
          aria-disabled={busy || undefined}
          onClick={() => {
            if (!busy) void query.refetch()
          }}
        >
          {paused ? 'Waiting…' : busy ? 'Reading…' : query.isError ? 'Retry' : 'Refresh'}
        </PillButton>
      </header>
      {query.isError && !paused && (
        <div className="mt-4">
          <ErrorState
            title={
              system ? 'Could not refresh device information' : 'Device information unavailable'
            }
            message={
              system
                ? 'Showing last known details. Current values could not be confirmed.'
                : 'Device information could not be read. Select Retry to try again.'
            }
          />
        </div>
      )}
      {busy && (
        <div className="mt-4">
          <LoadingState
            message={
              paused
                ? system
                  ? 'Waiting for connection. Showing last known details; current values are unconfirmed.'
                  : 'Waiting for connection. Device information is unavailable until the read resumes.'
                : system
                  ? 'Checking current device information. Showing last known details.'
                  : 'Reading device information…'
            }
          />
        </div>
      )}
      {system && (
        <div className={styles.pair}>
          <ExpressiveSurface
            tone={busy || query.isError ? 'neutral' : 'primary'}
            className={styles.identity}
          >
            <h3 className="text-title-medium font-semibold">Your cloud device</h3>
            <dl>
              <InfoRow label="Hostname" value={system.hostname} mono />
              <InfoRow label="Operating system" value={system.os.name + ' ' + system.os.version} />
            </dl>
          </ExpressiveSurface>
          <div className={styles.preferences}>
            <SettingRow
              title="Developer mode"
              description="Show technical device details in Settings. This only changes the display, not access or system settings."
            >
              <Switch
                label="Developer mode"
                checked={developerVisibility}
                onCheckedChange={changeDeveloperVisibility}
              />
            </SettingRow>
            <p className="text-body-small text-on-surface-variant">
              Saved in this browser when browser storage is available.
            </p>
            {developerVisibility && (
              <dl className="mt-2">
                <InfoRow label="Architecture" value={system.kernel.architecture} mono />
                <InfoRow label="Kernel" value={system.kernel.release} mono />
              </dl>
            )}
          </div>
        </div>
      )}
      {adminId && <PowerEvidence key={adminId} />}
    </div>
  )
}
export function AccessibilitySettings() {
  const { reduceTransparency } = useTheme()
  return (
    <div className={styles.pair}>
      <h2 className={styles.heading}>Accessibility</h2>
      <ExpressiveSurface tone="tertiary" className={styles.identity}>
        <h3 className="text-title-medium font-semibold">Interaction</h3>
        <dl>
          <InfoRow label="Touch targets" value="44 px minimum" />
        </dl>
      </ExpressiveSurface>
      <SettingsSection title="Display preferences">
        <dl>
          <InfoRow label="Reduced motion" value="Follows operating system" />
          <InfoRow label="Forced colors" value="Supported" />

          <InfoRow label="Transparency" value={reduceTransparency ? 'Reduced' : 'Standard'} />
        </dl>
      </SettingsSection>
    </div>
  )
}
export function AboutSettings({
  adminId,
  sessionConfirmed = true,
}: { adminId?: string; sessionConfirmed?: boolean } = {}) {
  const build = useCoreBuildVersion()
  const copyButtonRef = useRef<HTMLButtonElement>(null)
  const buildCardRef = useRef<HTMLDivElement>(null)
  const wasErrored = useRef(false)
  const [retryRequested, setRetryRequested] = useState(false)
  const retryInFlight = retryRequested && build.isFetching

  function requestRetry() {
    if (retryInFlight) return
    setRetryRequested(true)
    void build.refetch()
  }

  // Focus recovery is tied to an explicit Retry press: a background refetch
  // (for example on window focus) must not steal focus from the user's current
  // element. The intent is dropped once a failed Retry settles so a later
  // background recovery cannot consume it, and focus only moves when nothing
  // else holds it; a disabled copy action falls back to the build card.
  useEffect(() => {
    if (build.isError) {
      wasErrored.current = true
      if (retryRequested && !build.isFetching) setRetryRequested(false)
      return
    }
    if (wasErrored.current && build.data) {
      wasErrored.current = false
      if (!retryRequested) return
      setRetryRequested(false)
      const active = document.activeElement
      if (active instanceof HTMLElement && active !== document.body) return
      const copy = copyButtonRef.current
      if (copy && !copy.disabled) copy.focus()
      else buildCardRef.current?.focus()
    }
  }, [build.data, build.isError, build.isFetching, retryRequested])
  const buildRows = build.data && (
    <dl>
      <InfoRow label="Version" value={build.data.version} mono />
      <InfoRow label="Commit" value={build.data.commit ?? 'Not recorded'} mono />
      <InfoRow label="Build time (UTC)" value={build.data.buildTime ?? 'Not recorded'} mono />
    </dl>
  )
  return (
    <div className={styles.pair}>
      <h2 className={styles.heading}>About useCloudOS</h2>
      <ExpressiveSurface tone="secondary" className={styles.identity + ' ' + styles.platform}>
        <h3 className="text-title-medium font-semibold">Personal cloud operating environment</h3>
        <dl>
          <InfoRow label="Theme engine" value="Material Color Utilities · Tonal Spot" />
          <InfoRow label="Runtime" value="Native Linux cloud-core" />
        </dl>
      </ExpressiveSurface>
      <SettingsSection
        title="Running Core build"
        description="The Core process currently serving this shell. Linux host details are in the Device info section; application versions are in Store."
      >
        {build.data ? (
          // A pending Retry keeps the stale warning visible: react-query
          // clears isError while the refetch is in flight.
          build.isError || retryInFlight ? (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <StatusChip tone="warning">Last confirmed build</StatusChip>
                <p className="min-w-0 text-body-small [overflow-wrap:anywhere] text-on-surface-variant">
                  The latest read failed, so this build is not confirmed as current.
                </p>
                <PillButton onClick={requestRetry} aria-disabled={retryInFlight || undefined}>
                  Retry
                </PillButton>
                {retryInFlight && <p role="status">Retrying the build read…</p>}
              </div>
              {buildRows}
            </>
          ) : (
            <div ref={buildCardRef} tabIndex={-1}>
              {buildRows}
              <BuildInfoCopy build={build.data} buttonRef={copyButtonRef} />
            </div>
          )
        ) : build.isError || retryInFlight ? (
          <div className="space-y-2">
            <ErrorState message="Could not read the running Core build." />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <PillButton onClick={requestRetry} aria-disabled={retryInFlight || undefined}>
                Retry
              </PillButton>
              {retryInFlight && <p role="status">Retrying the build read…</p>}
            </div>
          </div>
        ) : (
          <p role="status">Reading the running Core build…</p>
        )}
      </SettingsSection>
      <div className={styles.updates}>
        <CoreUpdateSettings
          reading={buildReading(build)}
          adminId={adminId}
          sessionConfirmed={sessionConfirmed}
          developerVisibility={readDeveloperVisibility()}
        />
      </div>
    </div>
  )
}

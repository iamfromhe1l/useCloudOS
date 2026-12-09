import { useEffect, useRef } from 'react'

import { useCoreBuildVersion, useSystemInfo } from '@/entities/system'
import { useTheme } from '@/shared/config/theme'
import {
  EmptyState,
  ErrorState,
  InfoRow,
  LoadingState,
  PillButton,
  SettingsSection,
  StatusChip,
} from '@/shared/ui'

import { BuildInfoCopy } from './BuildInfoCopy'
import styles from './Settings.module.css'
export function ComingLater({ title }: { title: string }) {
  return <EmptyState title={title} message="Coming later. This capability is not enabled yet." />
}
export function SystemSettings() {
  const query = useSystemInfo()
  if (query.isPending) return <LoadingState />
  if (query.isError) return <ErrorState message="Failed to load system information." />
  const system = query.data
  return (
    <div>
      <h2 className={styles.heading}>System</h2>
      <SettingsSection title="Linux host">
        <dl>
          <InfoRow label="Hostname" value={system.hostname} mono />
          <InfoRow label="Operating system" value={system.os.name + ' ' + system.os.version} />
          <InfoRow label="Architecture" value={system.kernel.architecture} mono />
          <InfoRow label="Kernel" value={system.kernel.release} mono />
        </dl>
      </SettingsSection>
    </div>
  )
}
export function AccessibilitySettings() {
  const { reduceTransparency } = useTheme()
  return (
    <div>
      <h2 className={styles.heading}>Accessibility</h2>
      <SettingsSection title="Interaction">
        <dl>
          <InfoRow label="Reduced motion" value="Follows operating system" />
          <InfoRow label="Forced colors" value="Supported" />
          <InfoRow label="Touch targets" value="44 px minimum" />
          <InfoRow label="Transparency" value={reduceTransparency ? 'Reduced' : 'Standard'} />
        </dl>
      </SettingsSection>
    </div>
  )
}
export function AboutSettings() {
  const build = useCoreBuildVersion()
  const copyButtonRef = useRef<HTMLButtonElement>(null)
  const wasErrored = useRef(false)
  // When a failed read clears after Retry, the Retry button is removed and
  // focus would fall to the body; move it to the restored copy action instead.
  // Gate on build.data so the intermediate pending state of a refetch that has
  // no prior data does not consume the recovery flag before the copy action exists.
  useEffect(() => {
    if (build.isError) {
      wasErrored.current = true
      return
    }
    if (wasErrored.current && build.data) {
      wasErrored.current = false
      copyButtonRef.current?.focus()
    }
  }, [build.data, build.isError])
  const buildRows = build.data && (
    <dl>
      <InfoRow label="Version" value={build.data.version} mono />
      <InfoRow label="Commit" value={build.data.commit ?? 'Not recorded'} mono />
      <InfoRow label="Build time (UTC)" value={build.data.buildTime ?? 'Not recorded'} mono />
    </dl>
  )
  return (
    <div>
      <h2 className={styles.heading}>About useCloudOS</h2>
      <SettingsSection title="Personal cloud operating environment">
        <dl>
          <InfoRow label="Theme engine" value="Material Color Utilities · Tonal Spot" />
          <InfoRow label="Runtime" value="Native Linux cloud-core" />
        </dl>
      </SettingsSection>
      <SettingsSection
        title="Running Core build"
        description="The Core process currently serving this shell. Linux host details are in the System section; application versions are in Store."
      >
        {build.data ? (
          build.isError ? (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <StatusChip tone="warning">Last confirmed build</StatusChip>
                <p className="min-w-0 text-body-small [overflow-wrap:anywhere] text-on-surface-variant">
                  The latest read failed, so this build is not confirmed as current.
                </p>
                <PillButton onClick={() => void build.refetch()}>Retry</PillButton>
              </div>
              {buildRows}
            </>
          ) : (
            <>
              {buildRows}
              <BuildInfoCopy build={build.data} buttonRef={copyButtonRef} />
            </>
          )
        ) : build.isError ? (
          <div className="space-y-2">
            <ErrorState message="Could not read the running Core build." />
            <PillButton onClick={() => void build.refetch()}>Retry</PillButton>
          </div>
        ) : (
          <p role="status">Reading the running Core build…</p>
        )}
      </SettingsSection>
    </div>
  )
}

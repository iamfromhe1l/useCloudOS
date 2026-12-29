import { buttonClassName } from '@usecloud/ui'
import { useRef } from 'react'

import { RestoreCopy } from '@/features/restore-copy'
import { type BackupState, type Job, planRoute } from '@/shared/api'

import { BackupRecoveryKit } from './BackupRecoveryKit'
import { parseBackupTime } from './backupTime'
import { BackupTrialRestore, type TrialReadOrder } from './BackupTrialRestore'
import { SnapshotBrowser } from './SnapshotBrowser'

export function BackupRestore({
  planId,
  state,
  snapshots,
  readOrder,
  stateUnconfirmed,
  inventoryBlocked,
  repositoryBlockedReason,
  selected,
  setSelected,
  surface,
}: {
  planId: string
  state: BackupState
  snapshots: Job[]
  stateUnconfirmed?: boolean
  inventoryBlocked?: boolean
  readOrder?: TrialReadOrder
  repositoryBlockedReason: string
  selected: string
  setSelected: (value: string) => void
  surface: string
}) {
  const point = snapshots.find((job) => job.snapshot === selected)
  const reportDate =
    !inventoryBlocked &&
    !stateUnconfirmed &&
    point?.kind === 'backup' &&
    point.status === 'succeeded' &&
    snapshots.filter((job) => job.snapshot === selected).length === 1
      ? parseBackupTime(point.time)?.toISOString()
      : undefined
  const canCopy =
    point &&
    (state.sourceKind === 'file' || state.sourceKind === undefined) &&
    Array.isArray(state.copySnapshots) &&
    state.copySnapshots.includes(selected)
  const entries = Array.isArray(state.entryCopyPoints)
    ? state.entryCopyPoints.filter((entry) => entry?.snapshot === selected)
    : []
  const revision = entries.length === 1 ? entries[0]?.revision : undefined
  const eligible =
    reportDate &&
    selected &&
    state.source &&
    typeof revision === 'string' &&
    /^[a-f0-9]{64}$/.test(revision)
  const copy =
    eligible && typeof globalThis.crypto?.subtle?.digest === 'function'
      ? {
          source: state.source,
          name: state.name || state.source,
          time: reportDate,
          revision,
        }
      : undefined

  const recoveryKit = useRef<HTMLElement>(null)

  return (
    <section className={surface + ' grid gap-4'}>
      <h2 className="text-xl font-medium">Restore points</h2>
      {!snapshots.length && (
        <div className="grid gap-1">
          {repositoryBlockedReason ? (
            <>
              <p>No restore points are listed in the last known history.</p>
              <p role="status">{repositoryBlockedReason}</p>
            </>
          ) : (
            <>
              <p>Run a backup to create your first restore point.</p>
              <p className="text-sm text-on-surface-variant">
                A restore point is a saved version of your files that you can restore later. Create
                one from the Overview tab.
              </p>
            </>
          )}
        </div>
      )}
      {snapshots.length > 0 && (
        <label className="grid gap-2">
          Backup date
          <select
            className="min-w-0 rounded-shape-control border border-[var(--uc-outline)] bg-[var(--uc-surface)] p-3"
            value={selected}
            onChange={(event) => setSelected(event.target.value)}
          >
            <option value="">Choose a restore point</option>
            {snapshots.map((point) => (
              <option key={point.snapshot} value={point.snapshot}>
                {new Date(point.time).toLocaleString()}
              </option>
            ))}
          </select>
        </label>
      )}
      {selected && (
        <div className="grid gap-3">
          {repositoryBlockedReason ? (
            <p role="status">{repositoryBlockedReason}</p>
          ) : (
            <>
              {!canCopy && (
                <p>
                  Download a copy of <strong className="break-all">{state.source}</strong> from the
                  selected date. The source stays in place.
                </p>
              )}
              {state.sourceKind === 'directory' && eligible && !copy && (
                <p role="status" className="text-sm text-on-surface-variant">
                  This browser can’t verify copies here. Use HTTPS with Web Crypto or download the
                  file.
                </p>
              )}
              {state.sourceKind === 'directory' && (
                <SnapshotBrowser
                  key={JSON.stringify([planId, selected, copy?.source, copy?.time, copy?.revision])}
                  compare={eligible ? { source: state.source, revision } : undefined}
                  copy={copy}
                  planId={planId}
                  snapshot={selected}
                />
              )}
            </>
          )}
          {canCopy && (
            <RestoreCopy
              key={JSON.stringify([planId, selected, state.source])}
              point={{ plan: planId, snapshot: selected, source: state.source }}
              name={state.name || state.source}
              time={point.time}
              blocked={!!repositoryBlockedReason || !!stateUnconfirmed}
            />
          )}
          <BackupTrialRestore
            key={selected}
            planId={planId}
            snapshot={selected}
            folder={state.sourceKind === 'directory'}
            readOrder={readOrder}
            stateUnconfirmed={stateUnconfirmed}
            attempt={state.trials?.find((trial) => trial.snapshot === selected)}
            disabled={Boolean(repositoryBlockedReason)}
            onOpenRecoveryKit={
              repositoryBlockedReason ? undefined : () => recoveryKit.current?.focus()
            }
          />
          {!repositoryBlockedReason && (
            <a
              className={buttonClassName({
                tone: canCopy ? 'neutral' : 'primary',
                className: 'w-fit',
              })}
              href={'/api/apps/backup/' + planRoute('restore', planId, { snapshot: selected })}
            >
              {state.sourceKind === 'directory'
                ? 'Download folder archive'
                : 'Download restored file'}
            </a>
          )}
        </div>
      )}
      <BackupRecoveryKit
        ref={recoveryKit}
        planId={planId}
        snapshot={selected}
        hasSnapshots={snapshots.length > 0}
        repositoryBlocked={Boolean(repositoryBlockedReason)}
        reportDate={reportDate}
      />
    </section>
  )
}

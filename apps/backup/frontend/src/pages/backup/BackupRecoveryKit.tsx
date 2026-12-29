import { buttonClassName, Icon, StatusChip } from '@usecloud/ui'
import type { Ref } from 'react'

import { RecoveryReport } from '@/features/recovery-report'
import { planRoute } from '@/shared/api'

export function BackupRecoveryKit({
  planId,
  snapshot,
  hasSnapshots,
  reportDate,
  repositoryBlocked,
  ref,
}: {
  planId: string
  snapshot: string
  hasSnapshots: boolean
  reportDate?: string
  repositoryBlocked: boolean
  ref?: Ref<HTMLElement>
}) {
  return (
    <section
      ref={ref}
      tabIndex={-1}
      className="grid min-w-0 gap-3 rounded-shape-large bg-surface-container p-4 [overflow-wrap:anywhere]"
      aria-label="Recovery kit"
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-title-medium font-semibold">
          <span className="grid size-11 shrink-0 place-items-center rounded-shape-large bg-secondary-container text-on-secondary-container">
            <Icon name="restartAlt" />
          </span>
          Recovery kit
        </h3>
        {hasSnapshots && <StatusChip tone="neutral">External recovery not verified</StatusChip>}
      </header>
      {!hasSnapshots ? (
        <p>
          {repositoryBlocked
            ? 'Recovery instructions will be available after a restore point is confirmed.'
            : 'Create a backup before exporting recovery instructions.'}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-body-small">
              Selected date · Instructions only, no files or password.
            </p>
            {snapshot ? (
              <a
                className={buttonClassName({ tone: 'tonal' })}
                href={'/api/apps/backup/' + planRoute('recovery-kit', planId, { snapshot })}
              >
                Download recovery instructions
              </a>
            ) : (
              <p>Choose a backup date to export its instructions.</p>
            )}
          </div>
          <h4 className="text-label-large font-semibold">
            For another computer · Keep separately from this guide
          </h4>
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-1">
            <div className="rounded-shape-row bg-surface-container-high p-3">
              <dt className="flex items-center gap-2 font-semibold">
                <Icon name="storage" className="size-5 shrink-0" />
                Repository copy
              </dt>
              <dd className="mt-1 text-body-small">
                Keep a complete copy of the backup repository outside this NAS.
              </dd>
            </div>
            <div className="rounded-shape-row bg-surface-container-high p-3">
              <dt className="flex items-center gap-2 font-semibold">
                <Icon name="settings" className="size-5 shrink-0" />
                Recovery password
              </dt>
              <dd className="mt-1 text-body-small">Settings → Backup repository</dd>
            </div>
          </dl>
          {snapshot &&
            (reportDate && planId && !repositoryBlocked && /^[a-f0-9]{64}$/.test(snapshot) ? (
              <RecoveryReport
                key={JSON.stringify([planId, snapshot, reportDate])}
                planId={planId}
                snapshot={snapshot}
                savedAt={reportDate}
              />
            ) : (
              <p className="text-body-small">
                Inventory check unavailable until Backup confirms this point.
              </p>
            ))}
          <details className="text-body-small text-on-surface-variant">
            <summary className="cursor-pointer py-3 font-medium">
              What the guide cannot verify
            </summary>
            <p>The instructions do not include a copy and do not verify one on another computer.</p>
            <p>
              Settings → Backup repository explains where the repository is stored and provides the
              recovery password. It does not export the repository.
            </p>
          </details>
        </>
      )}
    </section>
  )
}

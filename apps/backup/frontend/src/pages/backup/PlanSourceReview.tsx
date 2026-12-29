import { Icon, StatusChip } from '@usecloud/ui'

import type { BackupState, PlanSummary } from '@/shared/api'

import { pathRelation, planLabel, repositoryLabel, sharedPath } from './planSources'

export function SourceComparison({
  plan,
  plans,
  stale,
}: {
  plan: PlanSummary
  plans: PlanSummary[]
  stale: boolean
}) {
  const comparable = sharedPath(plan.source)
  const related = stale
    ? []
    : plans.flatMap((other) => {
        const relation = other.id === plan.id ? undefined : pathRelation(plan.source, other.source)
        return relation ? [{ other, relation }] : []
      })
  return (
    <div className="grid min-w-0 gap-1 text-body-small">
      <p className="flex flex-wrap items-center gap-2 text-on-surface-variant">
        <Icon name="folder" className="size-5 shrink-0" />
        {stale ? 'Last known Shared source' : 'Shared source'} ·{' '}
        <bdi className="min-w-0 font-mono break-all whitespace-pre-wrap text-on-surface">
          {comparable ? plan.source : 'Path unavailable for comparison'}
        </bdi>
      </p>
      {related.length > 0 && (
        <details>
          <summary className="cursor-pointer py-3 font-medium text-primary">
            Related source paths ({related.length})
          </summary>
          <ul className="grid gap-2">
            {related.map(({ other, relation }) => (
              <li
                key={other.id}
                className="flex min-w-0 flex-wrap items-center gap-2 rounded-shape-medium bg-surface-container-high p-2 [overflow-wrap:anywhere]"
              >
                <StatusChip tone={relation === 'Same path' ? 'warning' : 'info'}>
                  {relation}
                </StatusChip>
                <bdi>{planLabel(other, plans)}</bdi>
                <bdi className="min-w-0 font-mono break-all whitespace-pre-wrap text-on-surface">
                  {other.source}
                </bdi>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-on-surface-variant">
            Only saved paths are compared. This does not verify which files were copied.
          </p>
        </details>
      )}
    </div>
  )
}

export function SourceReview({ state, stale }: { state: BackupState; stale: boolean }) {
  const destination = repositoryLabel(state.destination, state.mediaConfigured)
  return (
    <details className="min-w-0 text-body-small [overflow-wrap:anywhere]">
      <summary className="cursor-pointer py-3 font-medium text-primary">
        Review source and repository
      </summary>
      {stale && (
        <p className="mb-2 font-semibold">
          Last known configuration. Current settings could not be confirmed.
        </p>
      )}
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-2">
        <div className="grid content-start gap-1 rounded-shape-medium bg-surface-container p-3">
          <dt className="flex items-center gap-2 font-semibold">
            <Icon name="folder" className="size-5 shrink-0" />
            Shared source ·{' '}
            {state.sourceKind === 'directory'
              ? 'Folder'
              : state.sourceKind === 'file' || state.sourceKind === undefined
                ? 'File'
                : 'Type unknown'}
          </dt>
          <dd>
            <bdi className="min-w-0 font-mono break-all whitespace-pre-wrap text-on-surface">
              {sharedPath(state.source) ? state.source : 'Path unavailable for comparison'}
            </bdi>
          </dd>
        </div>
        <div className="grid content-start gap-1 rounded-shape-medium bg-surface-container p-3">
          <dt className="flex items-center gap-2 font-semibold">
            <Icon name="storage" className="size-5 shrink-0" />
            Repository location · {destination}
          </dt>
          <dd>
            {state.destination === 'media'
              ? state.mediaConfigured === false
                ? 'The plan targets a drive, but no backup drive location was reported as configured.'
                : state.mediaConfigured === true
                  ? 'The plan targets a configured drive. Its connection and availability are not checked here.'
                  : 'Drive configuration is unknown.'
              : state.destination === undefined || state.destination === 'local'
                ? 'The repository uses Backup app storage on this NAS.'
                : 'This service did not report a recognized location.'}
          </dd>
        </div>
      </dl>
      <p className="mt-2 text-on-surface-variant">
        A saved plan does not prove a successful backup or that the repository is on a separate
        physical disk.
      </p>
    </details>
  )
}

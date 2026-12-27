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
    <div className="grid min-w-0 gap-1 text-sm">
      <p>
        {stale ? 'Last known Shared source' : 'Shared source'} ·{' '}
        <bdi className="font-mono break-all whitespace-pre-wrap">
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
              <li key={other.id}>
                <span className="font-medium">{relation}</span> ·{' '}
                <bdi>{planLabel(other, plans)}</bdi>
                <bdi className="block font-mono break-all whitespace-pre-wrap">{other.source}</bdi>
              </li>
            ))}
          </ul>
          <p className="mt-2">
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
    <details className="min-w-0 text-sm">
      <summary className="cursor-pointer py-3 font-medium text-primary">
        Review source and repository
      </summary>
      {stale && <p>Last known configuration. Current settings could not be confirmed.</p>}
      <dl className="grid gap-2">
        <div>
          <dt className="font-medium">
            Shared source ·{' '}
            {state.sourceKind === 'directory'
              ? 'Folder'
              : state.sourceKind === 'file' || state.sourceKind === undefined
                ? 'File'
                : 'Type unknown'}
          </dt>
          <dd>
            <bdi className="font-mono break-all whitespace-pre-wrap">
              {sharedPath(state.source) ? state.source : 'Path unavailable for comparison'}
            </bdi>
          </dd>
        </div>
        <div>
          <dt className="font-medium">Repository location · {destination}</dt>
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
      <p className="mt-2">
        A saved plan does not prove a successful backup or that the repository is on a separate
        physical disk.
      </p>
    </details>
  )
}

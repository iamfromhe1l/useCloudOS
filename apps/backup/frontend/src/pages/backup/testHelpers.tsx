import { renderToStaticMarkup } from 'react-dom/server'

import { type Job, type OperationSummary, type TrialAttempt } from '@/shared/api'

import { BackupOverview } from './BackupOverview'

export function render(overrides: {
  last?: Job
  lastAttempt?: Job
  check?: Job
  blocked?: boolean
  source?: string
  destination?: 'local' | 'media'
  mediaConfigured?: boolean
  stateUnavailable?: boolean
  latestOperation?: OperationSummary
  trials?: TrialAttempt[]
  jobs?: Job[]
}) {
  return renderToStaticMarkup(
    <BackupOverview
      state={{
        source: overrides.source ?? 'documents',
        destination: overrides.destination,
        mediaConfigured: overrides.mediaConfigured,
        jobs: overrides.jobs ?? [],
        ...(overrides.latestOperation && { latestOperation: overrides.latestOperation }),
        ...(overrides.trials && { trials: overrides.trials }),
      }}
      last={overrides.last}
      lastAttempt={overrides.lastAttempt}
      check={overrides.check}
      blocked={overrides.blocked ?? false}
      onBackup={() => {}}
      stateUnavailable={overrides.stateUnavailable ?? false}
      onReviewRestore={() => {}}
      onActivity={() => {}}
    />,
  )
}

export const succeeded = (time: string, snapshot: string): Job => ({
  kind: 'backup',
  status: 'succeeded',
  time,
  snapshot,
})

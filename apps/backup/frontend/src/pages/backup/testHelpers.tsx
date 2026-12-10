import { renderToStaticMarkup } from 'react-dom/server'

import { type Job, type OperationSummary, type TrialAttempt } from '@/shared/api'

import { BackupOverview } from './BackupOverview'

const surface = 'rounded-2xl bg-surface p-4'

export function render(overrides: {
  last?: Job
  lastAttempt?: Job
  check?: Job
  blocked?: boolean
  source?: string
  destination?: 'local' | 'media'
  stateUnavailable?: boolean
  latestOperation?: OperationSummary
  trials?: TrialAttempt[]
}) {
  return renderToStaticMarkup(
    <BackupOverview
      state={{
        source: overrides.source ?? 'documents',
        destination: overrides.destination,
        jobs: [],
        ...(overrides.latestOperation && { latestOperation: overrides.latestOperation }),
        ...(overrides.trials && { trials: overrides.trials }),
      }}
      last={overrides.last}
      lastAttempt={overrides.lastAttempt}
      check={overrides.check}
      blocked={overrides.blocked ?? false}
      onBackup={() => {}}
      stateUnavailable={overrides.stateUnavailable ?? false}
      surface={surface}
    />,
  )
}

export const succeeded = (time: string, snapshot: string): Job => ({
  kind: 'backup',
  status: 'succeeded',
  time,
  snapshot,
})

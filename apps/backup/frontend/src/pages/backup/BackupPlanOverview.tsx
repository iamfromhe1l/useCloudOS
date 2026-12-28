import type { ComponentProps } from 'react'

import { BackupFirstSteps } from './BackupFirstSteps'
import { BackupOverview } from './BackupOverview'
import { confirmedTrialResult } from './BackupTrialRestore'

export function BackupPlanOverview({
  blockedReason,
  onOpenSection,
  ...overview
}: ComponentProps<typeof BackupOverview> & {
  blockedReason?: string
  onOpenSection: (section: 'Restore' | 'Settings') => void
}) {
  const { state, last, stateUnavailable } = overview
  // Only a successful trial for the current snapshot confirms tested restore.
  const latestSnapshotTrial = last?.snapshot
    ? state.trials?.find((trial) => trial.snapshot === last.snapshot)
    : undefined

  return (
    <>
      <BackupOverview {...overview} />
      <BackupFirstSteps
        hasBackup={Boolean(last)}
        restoreVerified={Boolean(confirmedTrialResult(latestSnapshotTrial))}
        schedule={state.schedule}
        stateUnavailable={stateUnavailable}
        blockedReason={blockedReason}
        scheduleError={state.scheduleError}
        onOpenSection={(section) =>
          section === 'Restore' ? overview.onReviewRestore() : onOpenSection(section)
        }
      />
    </>
  )
}

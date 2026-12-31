import type { PlanList, PlanSummary } from '@/shared/api'

import { confirmedTrialResult, trialDate } from './BackupTrialRestore'

export function protection(plan: PlanSummary) {
  const { latestBackup: copy, latestTrial, schedule, protection: evidence } = plan
  const saved =
    copy?.kind === 'backup' &&
    copy.status === 'succeeded' &&
    typeof copy.snapshot === 'string' &&
    copy.snapshot.trim() &&
    trialDate(copy.time)
      ? copy
      : undefined
  const trial =
    saved && (latestTrial?.snapshot === saved.snapshot ? latestTrial : evidence?.snapshotTrial)
  const matched = trial && trial.snapshot === saved?.snapshot ? trial : undefined
  const verified = Boolean(
    saved &&
    matched &&
    confirmedTrialResult(matched) &&
    matched.time.slice(0, -1) >= saved.time.slice(0, -1),
  )
  const manual = !schedule || schedule.cadence === 'manual'
  const active = !manual && !schedule.paused
  const scheduleUnknown =
    evidence?.scheduleUnknown ||
    (active &&
      (!['daily', 'weekly', '6h', '12h'].includes(schedule.cadence) || !trialDate(schedule.next)))
  const skipped = active && evidence?.skippedAt
  const issues: string[] = []
  if (!saved) issues.push(copy ? 'Copy unconfirmed' : 'No confirmed copy')
  else if (!verified)
    issues.push(
      matched?.status === 'running'
        ? 'Trial in progress'
        : matched?.status === 'failed'
          ? 'Latest copy trial failed'
          : 'Latest copy not verified',
    )
  if (evidence?.lastBackupFailed) issues.push('Last backup did not finish successfully')
  if (skipped) issues.push('Scheduled backup skipped')
  if (scheduleUnknown) issues.push('Schedule unconfirmed')
  if (evidence?.driveUnconfigured) issues.push('Backup drive not configured')
  if (evidence?.driveFailureAt) issues.push('Drive unavailable at last error')
  if (!evidence) issues.push('Limited plan history')
  return { saved, matched, verified, issues, skipped, scheduleUnknown, manual }
}

export function validCatalog(next: PlanList) {
  if (
    !Array.isArray(next?.plans) ||
    new Set(next.plans.map((p) => p.id)).size !== next.plans.length ||
    next.plans.some(
      (p) =>
        typeof p.id !== 'string' ||
        !p.id ||
        typeof p.name !== 'string' ||
        typeof p.source !== 'string',
    )
  )
    return false
  return true
}

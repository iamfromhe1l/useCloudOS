import { expect, it } from 'vitest'

import type { PlanSummary, TrialAttempt } from '@/shared/api'

import { protection } from './protection'

const trial: TrialAttempt = {
  snapshot: 'new',
  time: '2026-03-01T12:00:01Z',
  status: 'succeeded',
  result: { folder: false, files: 0, directories: 0, bytes: 0 },
}
const plan: PlanSummary = {
  id: 'a',
  name: 'Family',
  source: 'docs',
  latestBackup: {
    kind: 'backup',
    snapshot: 'new',
    status: 'succeeded',
    time: '2026-03-01T12:00:00Z',
  },
  protection: {},
  latestTrial: trial,
}
it('counts only confirmed trials of this exact saved version', () => {
  expect(protection(plan).verified).toBe(true)
  for (const patch of [
    { snapshot: 'old' },
    { time: '2026-03-01T11:59:59Z' },
    { result: undefined },
    { status: 'failed' as const },
  ])
    expect(protection({ ...plan, latestTrial: { ...trial, ...patch } }).verified).toBe(false)
  expect(
    protection({
      ...plan,
      latestTrial: { ...trial, snapshot: 'old' },
      protection: { snapshotTrial: trial },
    }).verified,
  ).toBe(true)
  expect(
    protection({
      ...plan,
      latestTrial: { ...trial, status: 'failed' },
      protection: { snapshotTrial: trial },
    }).verified,
  ).toBe(false)
})
it('keeps skipped history separate from a due date, disabled schedules and missing clocks', () => {
  const daily = { cadence: 'daily', next: '2020-01-01T01:00:00Z' }
  expect(protection({ ...plan, schedule: daily }).issues).toEqual([])
  for (const schedule of [undefined, { ...daily, paused: true }, { ...daily, cadence: 'manual' }])
    expect(protection({ ...plan, schedule, protection: { skippedAt: trial.time } }).issues).toEqual(
      [],
    )
  expect(
    protection({ ...plan, schedule: daily, protection: { skippedAt: trial.time } }).issues,
  ).toEqual(['Scheduled backup skipped'])
  expect(protection({ ...plan, schedule: { ...daily, next: 'invalid' } }).scheduleUnknown).toBe(
    true,
  )
})
it('retains a successful copy despite later issues and never invents a missing result', () => {
  const summary = protection({
    ...plan,
    protection: { driveUnconfigured: true, driveFailureAt: trial.time, lastBackupFailed: true },
  })
  expect(summary.issues).toHaveLength(3)
  expect(summary.saved).toBe(plan.latestBackup)
  for (const latestBackup of [
    undefined,
    { ...plan.latestBackup!, time: 'bad' },
    { ...plan.latestBackup!, kind: 'check-subset' as const },
  ]) {
    const value = protection({ ...plan, latestBackup })
    expect(value.saved).toBeUndefined()
    expect(value.verified).toBe(false)
  }
})

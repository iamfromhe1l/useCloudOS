import { describe, expect, it } from 'vitest'

import type { Job } from '@/shared/api'

import { activityHistory, defaultReview } from './activityHistory'

const job: Job = { kind: 'backup', status: 'running', time: '2026-01-01T00:00:00Z' }
const latest = { kind: 'backup', status: 'running' }

describe('Per-plan activity review', () => {
  it('reserves active execution for a matching current summary and the head record', () => {
    const jobs = [job, job]
    expect(activityHistory(jobs, defaultReview, latest).rows.map((row) => row.outcome)).toEqual([
      'running',
      'unknown',
    ])
    for (const summary of [
      undefined,
      { ...latest, status: 'unknown' },
      { ...latest, kind: 'check' },
    ]) {
      expect(activityHistory(jobs, { ...defaultReview, outcome: 'running' }, summary).count).toBe(0)
      expect(activityHistory(jobs, { ...defaultReview, outcome: 'unknown' }, summary).count).toBe(2)
    }
  })
  it('keeps the original sequence for tied times and clamps a shorter refresh', () => {
    const jobs = Array.from({ length: 23 }, () => ({ ...job, status: 'interrupted' as const }))
    const original = [...jobs]
    const last = activityHistory(jobs, { ...defaultReview, page: 2 })
    expect(last.rows.map((row) => row.index)).toEqual([20, 21, 22])
    const reverse = activityHistory(jobs, { ...defaultReview, order: 'oldest' })
    expect(reverse.rows).toHaveLength(10)
    expect(reverse.rows[0]?.job).toBe(original[22])
    expect(jobs.every((row, index) => row === original[index])).toBe(true)
    expect(activityHistory(jobs.slice(0, 11), { ...defaultReview, page: 2 })).toMatchObject({
      page: 1,
      pages: 2,
      count: 11,
      rows: [{ index: 10 }],
    })
  })
  it('intersects kind and outcome without merging cancellations or unsupported records', () => {
    const jobs: Job[] = [
      { ...job, status: 'cancelled' },
      { ...job, status: 'interrupted' },
      { ...job, status: 'cancelled', scheduled: true },
      { ...job, kind: 'check', status: 'cancelled' },
      { ...job, kind: 'future', status: 'unrecognized' } as unknown as Job,
    ]
    for (const [kind, outcome, index] of [
      ['manual', 'cancelled', 0],
      ['manual', 'interrupted', 1],
      ['scheduled', 'cancelled', 2],
      ['check', 'cancelled', 3],
      ['unknown', 'unknown', 4],
    ] as const) {
      expect(
        activityHistory(jobs, { ...defaultReview, kind, outcome }).rows.map((r) => r.index),
      ).toEqual([index])
    }
    expect(activityHistory(jobs, { ...defaultReview, outcome: 'failed' }).rows).toEqual([])
  })
})

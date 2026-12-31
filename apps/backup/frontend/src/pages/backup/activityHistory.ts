import type { Job, OperationSummary } from '@/shared/api'

export const kinds = {
  manual: 'Manual backup',
  scheduled: 'Scheduled backup',
  check: 'Integrity check',
  subset: 'Partial check',
  unknown: 'Unknown operation',
}
export const icons = {
  manual: 'backup',
  scheduled: 'backup',
  check: 'storage',
  subset: 'storage',
  unknown: 'info',
} as const

export const outcomes = {
  running: 'Running',
  succeeded: 'Succeeded',
  failed: 'Failed',
  interrupted: 'Interrupted',
  cancelled: 'Cancelled',
  skipped: 'Skipped',
  unknown: 'Unknown or unconfirmed',
}

export const defaultReview = { kind: '', outcome: '', order: 'newest', page: 0 }

function classify(job: Job, index: number, latest?: OperationSummary) {
  const kind =
    job.kind === 'check-subset'
      ? 'subset'
      : job.kind === 'check'
        ? 'check'
        : job.kind === 'backup'
          ? job.scheduled
            ? 'scheduled'
            : 'manual'
          : 'unknown'
  const unconfirmed =
    job.status === 'running' &&
    (index !== 0 ||
      latest?.status !== 'running' ||
      latest.kind !== job.kind ||
      (kind === 'subset' &&
        (!Number.isInteger(job.part) ||
          !job.part ||
          job.part < 1 ||
          job.part > 8 ||
          latest.part !== job.part ||
          !job.time ||
          latest.startedAt !== job.time)))
  const outcome = unconfirmed || !Object.hasOwn(outcomes, job.status) ? 'unknown' : job.status
  return { job, index, kind, outcome, unconfirmed } as const
}

// Service order is authoritative even for equal timestamps. Keep only the
// requested page and the last page so a shorter refresh can clamp immediately.
export function activityHistory(
  jobs: Job[],
  review: typeof defaultReview,
  latest?: OperationSummary,
) {
  const limit = 10
  let count = 0
  let last: ReturnType<typeof classify>[] = []
  let requested = last
  for (let offset = 0; offset < jobs.length; offset++) {
    const index = review.order === 'oldest' ? jobs.length - 1 - offset : offset
    const row = classify(jobs[index]!, index, latest)
    if (
      (review.kind && row.kind !== review.kind) ||
      (review.outcome && row.outcome !== review.outcome)
    )
      continue
    if (count % limit === 0) {
      last = []
      if (count === review.page * limit) requested = last
    }
    last.push(row)
    count++
  }
  const pages = Math.max(1, Math.ceil(count / limit))
  const page = Math.min(review.page, pages - 1)
  return { rows: page === review.page ? requested : last, count, page, pages }
}

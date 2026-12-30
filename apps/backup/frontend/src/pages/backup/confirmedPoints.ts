import { validCopyPath } from '@/features/restore-copy'
import type { BackupState, Job } from '@/shared/api'

import { parseBackupTime } from './backupTime'
export type Point = { id: string; revision: string; date: string; iso: string }
export function confirmedPoints(plan: string, state: BackupState, snapshots: Job[]): Point[] {
  const entries = state.entryCopyPoints
  if (
    !plan ||
    typeof state.source !== 'string' ||
    !validCopyPath(state.source) ||
    !Array.isArray(entries)
  )
    return []
  const revisions = new Map<string, string | undefined>()
  for (const e of entries)
    if (e?.snapshot) revisions.set(e.snapshot, revisions.has(e.snapshot) ? undefined : e.revision)
  const ids = snapshots.map((j) => j.snapshot)
  const points: Point[] = []
  for (const job of snapshots) {
    const id = job.snapshot
    if (
      typeof id !== 'string' ||
      !id ||
      job.kind !== 'backup' ||
      job.status !== 'succeeded' ||
      ids.indexOf(id) !== ids.lastIndexOf(id)
    )
      continue
    const revision = revisions.get(id)
    const date = parseBackupTime(job.time)
    if (typeof revision === 'string' && /^[0-9a-f]{64}$/.test(revision) && date)
      points.push({ id, revision, date: date.toLocaleString(), iso: job.time })
  }
  return points
}

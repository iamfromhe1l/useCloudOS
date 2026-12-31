export type Job = {
  kind: 'backup' | 'check' | 'check-subset'
  part?: number
  status: 'running' | 'succeeded' | 'failed' | 'interrupted' | 'cancelled' | 'skipped'
  time: string
  scheduled?: boolean
  snapshot?: string
  error?: string
}
export type Schedule = { cadence: string; next: string; paused?: boolean }

export type RetentionValidation = { revision: string; missing: string[] }

export type RetentionPoint = { snapshot: string; time: string; keep: boolean }

export type CopyProgress = {
  phase: 'preparing' | 'sending' | 'finalizing'
  bytes?: number
  total?: number
}

export type TrialResult = {
  contentVerified?: boolean
  bytes: number
  folder: boolean
  files: number
  directories: number
}
export type TrialAttempt = {
  snapshot: string
  status: 'running' | 'succeeded' | 'failed' | 'interrupted'
  time: string
  result?: TrialResult
}

export type OperationSummary = {
  part?: number
  kind: string
  status: string
  startedAt?: string
}

export type BackupState = {
  entryCopyPoints?: { snapshot: string; revision: string }[]
  copySnapshots?: string[]
  name?: string
  source: string
  sourceKind?: 'file' | 'directory'
  destination?: 'local' | 'media'
  mediaConfigured?: boolean
  jobs: Job[] | null
  latestOperation?: OperationSummary
  trials?: TrialAttempt[]
  keepLast?: number
  retentionRevision?: string
  retentionPreview?: RetentionPoint[]
  schedule?: Schedule
  scheduleError?: string
  copyProgress?: CopyProgress
}

export type PlanSummary = {
  id: string
  name: string
  source: string
  latestBackup?: Job
  latestTrial?: TrialAttempt
  protection?: {
    snapshotTrial?: TrialAttempt
    skippedAt?: string
    driveFailureAt?: string
    driveUnconfigured?: boolean
    scheduleUnknown?: boolean
    lastBackupFailed?: boolean
  }
  schedule?: Schedule
}
export type PlanList = { plans: PlanSummary[]; mediaConfigured: boolean }

export function planRoute(route: string, plan: string, parameters: Record<string, string> = {}) {
  return route + '?' + new URLSearchParams({ ...parameters, plan })
}

export class BackupResponseError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function request<T>(
  route: string,
  body?: Record<string, string | number | boolean>,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch('/api/apps/backup/' + route, {
    ...(body && {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json' },
    }),
    cache: 'no-store',
    signal,
  })
  if (!response.ok) {
    if ([401, 403].includes(response.status) && !body && route.startsWith('state?')) {
      throw new BackupResponseError(response.status, 'Access to Backup status was denied.')
    }
    if (response.headers.get('Content-Type')?.startsWith('text/plain')) {
      throw new BackupResponseError(response.status, (await response.text()).trim())
    }
    throw new Error(
      'Backup is unavailable. Verify the application is running and access is granted.',
    )
  }
  return (response.status === 204 ? undefined : await response.json()) as T
}

export async function checkSubset(plan: string, part: number, signal: AbortSignal) {
  if (!plan || !Number.isInteger(part) || part < 1 || part > 8)
    throw new Error('Choose a group from 1 to 8.')
  let response: Response
  try {
    response = await fetch(
      '/api/apps/backup/' + planRoute('check-subset', plan, { part: String(part) }),
      {
        method: 'POST',
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      },
    )
  } catch {
    throw new Error('Start not confirmed. Review Activity before trying again.')
  }
  if (response.status === 204) return
  if (response.status === 403)
    throw new Error('Administrator access and permission to run Backup are required.')
  if (response.status === 404 || response.status === 405)
    throw new Error('Partial checks are unavailable for this plan or Backup version.')
  if (response.status === 409)
    throw new Error('Check the selected plan and wait for other repository work to finish.')
  throw new Error('Start not confirmed. Review Activity before trying again.')
}

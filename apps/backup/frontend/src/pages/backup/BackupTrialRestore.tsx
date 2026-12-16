import { Button } from '@usecloud/ui'
import { useEffect, useRef, useState } from 'react'

import { planRoute, request, type TrialAttempt } from '@/shared/api'

export const trialOutcome: Record<TrialAttempt['status'], string> = {
  running: 'In progress',
  succeeded: 'Passed',
  failed: 'Failed',
  interrupted: 'Interrupted',
}

function entryCount(count: number, noun: string) {
  return `${count.toLocaleString()} ${noun}${count === 1 ? '' : 's'}`
}

export function BackupTrialRestore({
  planId,
  snapshot,
  folder,
  attempt,
  disabled,
  onOpenRecoveryKit,
}: {
  planId: string
  snapshot: string
  folder: boolean
  attempt?: TrialAttempt
  disabled: boolean
  onOpenRecoveryKit?: () => void
}) {
  const controller = useRef<AbortController>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => () => controller.current?.abort(), [])

  async function run() {
    if (disabled || running) return
    const task = new AbortController()
    controller.current = task
    setRunning(true)
    setError('')
    try {
      const route = planRoute('restore', planId, { snapshot, trial: '1' })
      await request(route, {}, task.signal)
    } catch (failure) {
      if (!task.signal.aborted) setError((failure as Error).message)
    } finally {
      if (!task.signal.aborted) setRunning(false)
    }
  }

  const verified = attempt?.status === 'succeeded' ? attempt.result : undefined
  return (
    <div className="grid gap-2">
      <Button
        className="w-fit rounded-shape-control"
        tone="neutral"
        disabled={disabled || running}
        onClick={() => void run()}
      >
        Run trial restore
      </Button>
      <p className="text-sm text-on-surface-variant">
        {folder ? 'Reads and checks the folder archive' : 'Reads the selected file'} in temporary
        storage on this server. The source and repository stay unchanged. A trial restore is an
        optional check. Downloading a copy does not require one.
      </p>
      {running && <p role="status">Checking the stored {folder ? 'folder archive' : 'file'}…</p>}
      {!running && (
        <p role="status">
          {attempt ? (
            <>
              Latest trial for this version: {trialOutcome[attempt.status]} · Started{' '}
              <time dateTime={attempt.time}>{new Date(attempt.time).toLocaleString()}</time>
            </>
          ) : (
            'This version has not been tested.'
          )}
        </p>
      )}
      {!running && verified && (
        <p role="status">
          Trial restore passed. Read {verified.bytes.toLocaleString()} bytes
          {verified.folder
            ? ` and checked the archive structure: ${entryCount(verified.files, 'file')}, ${entryCount(verified.directories, 'folder')}.`
            : ' and matched the stored file size.'}{' '}
          Results apply to this server.
        </p>
      )}
      {!running && !error && verified && onOpenRecoveryKit && (
        <Button className="w-fit rounded-shape-control" tone="neutral" onClick={onOpenRecoveryKit}>
          Go to recovery kit for this snapshot
        </Button>
      )}
      {error && (
        <p className="text-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

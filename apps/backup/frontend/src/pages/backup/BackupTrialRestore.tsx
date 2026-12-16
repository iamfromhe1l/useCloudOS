import { Button } from '@usecloud/ui'
import { useEffect, useRef, useState } from 'react'

import { planRoute, request, type TrialAttempt, type TrialResult } from '@/shared/api'

export const trialOutcome: Record<TrialAttempt['status'], string> = {
  running: 'In progress',
  succeeded: 'Passed',
  failed: 'Failed',
  interrupted: 'Interrupted',
}

function entryCount(count: number, noun: string) {
  return `${count.toLocaleString()} ${noun}${count === 1 ? '' : 's'}`
}

type TrialRequest =
  | { status: 'running' }
  | { status: 'confirmed'; result: TrialResult; previousAttemptTime?: string; receivedAt: string }
  | { status: 'unconfirmed'; detail: string }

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
  const [current, setCurrent] = useState<TrialRequest>()
  const running = current?.status === 'running'

  useEffect(() => () => controller.current?.abort(), [])

  async function run() {
    if (disabled || running) return
    const task = new AbortController()
    controller.current = task
    setCurrent({ status: 'running' })
    try {
      const route = planRoute('restore', planId, { snapshot, trial: '1' })
      const result = await request<TrialResult>(route, {}, task.signal)
      if (!result) throw new Error('Backup did not return a trial result.')
      if (!task.signal.aborted) {
        setCurrent({
          status: 'confirmed',
          result,
          previousAttemptTime: attempt?.time,
          receivedAt: new Date().toISOString(),
        })
      }
    } catch (failure) {
      if (!task.signal.aborted) {
        setCurrent({
          status: 'unconfirmed',
          detail: failure instanceof Error ? failure.message : '',
        })
      }
    }
  }

  // POST returns the result without an attempt timestamp. Compare the server's
  // UTC timestamps against the last history entry seen when the request began.
  // Drop the UTC suffix so optional fractional seconds retain chronological order.
  const historyAdvanced =
    current?.status === 'confirmed' &&
    attempt &&
    (!current.previousAttemptTime ||
      attempt.time.slice(0, -1) > current.previousAttemptTime.slice(0, -1))
  const response = current?.status === 'confirmed' && !historyAdvanced ? current : undefined
  const showSaved = Boolean(current && !historyAdvanced)
  const verified =
    response?.result ??
    ((!current || historyAdvanced) && attempt?.status === 'succeeded' ? attempt.result : undefined)
  return (
    <div className="grid gap-2">
      <Button
        className="w-fit rounded-shape-control"
        tone="neutral"
        disabled={disabled}
        aria-disabled={running || undefined}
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
      {(attempt || !current) && (
        <p role="status">
          {attempt ? (
            <>
              {showSaved ? 'Saved trial' : 'Latest trial'} for this version:{' '}
              {trialOutcome[attempt.status]} · Started{' '}
              <time dateTime={attempt.time}>{new Date(attempt.time).toLocaleString()}</time>
            </>
          ) : (
            'This version has not been tested.'
          )}
        </p>
      )}
      {verified && (
        <p role="status">
          Trial restore passed. Read {verified.bytes.toLocaleString()} bytes
          {verified.folder
            ? ` and checked the archive structure: ${entryCount(verified.files, 'file')}, ${entryCount(verified.directories, 'folder')}.`
            : ' and matched the stored file size.'}{' '}
          Results apply to this server.
          {response && (
            <>
              {' '}
              Response received{' '}
              <time dateTime={response.receivedAt}>
                {new Date(response.receivedAt).toLocaleString()}
              </time>
              .
            </>
          )}
        </p>
      )}
      {verified && onOpenRecoveryKit && (
        <Button className="w-fit rounded-shape-control" tone="neutral" onClick={onOpenRecoveryKit}>
          Go to recovery kit for this snapshot
        </Button>
      )}
      {current?.status === 'unconfirmed' && (
        <p className="text-error" role="alert">
          This trial result could not be confirmed.{current.detail && ' ' + current.detail}
        </p>
      )}
    </div>
  )
}

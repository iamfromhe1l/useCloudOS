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

export type TrialReadOrder = { applied: number; started: () => number }

type TrialRequest =
  | { status: 'running' }
  | { status: 'confirmed'; result: TrialResult; readAtResponse?: number; receivedAt: string }
  | { status: 'superseded' }
  | { status: 'unconfirmed'; detail: string }

export function BackupTrialRestore({
  planId,
  snapshot,
  folder,
  attempt,
  readOrder,
  disabled,
  onOpenRecoveryKit,
}: {
  planId: string
  snapshot: string
  folder: boolean
  attempt?: TrialAttempt
  readOrder?: TrialReadOrder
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
          readAtResponse: readOrder?.started(),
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

  const storedSuccess = attempt?.status === 'succeeded' ? attempt.result : undefined
  // Only reads started after the POST response can supersede its confirmation.
  const observedAfterResponse =
    current?.status === 'confirmed' &&
    current.readAtResponse !== undefined &&
    readOrder !== undefined &&
    readOrder.applied > current.readAtResponse
  const superseded = current?.status === 'superseded' || (observedAfterResponse && !storedSuccess)
  if (superseded && current?.status === 'confirmed') setCurrent({ status: 'superseded' })

  const response = current?.status === 'confirmed' && !observedAfterResponse ? current : undefined
  const showSaved = Boolean(current && !superseded && !observedAfterResponse)
  const visibleAttempt = superseded && attempt?.status === 'succeeded' ? undefined : attempt
  const verified =
    response?.result ??
    (!current || (observedAfterResponse && !superseded) ? storedSuccess : undefined)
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
      {(visibleAttempt || !current || superseded) && (
        <p role="status">
          {visibleAttempt ? (
            <>
              {showSaved ? 'Saved trial' : 'Latest trial'} for this version:{' '}
              {trialOutcome[visibleAttempt.status]} · Started{' '}
              <time dateTime={visibleAttempt.time}>
                {new Date(visibleAttempt.time).toLocaleString()}
              </time>
            </>
          ) : superseded ? (
            'Current trial success is not confirmed. Run a new trial to check this version.'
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

import { Button, Icon, StatusChip } from '@usecloud/ui'
import { useEffect, useRef, useState } from 'react'

import {
  BackupResponseError,
  planRoute,
  request,
  type TrialAttempt,
  type TrialResult,
} from '@/shared/api'

import { parseBackupTime } from './backupTime'
import styles from './Workspace.module.css'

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
  | {
      status: 'confirmed'
      result: TrialResult
      readAtResponse?: number
      receivedAt: string
      previousAttemptTime?: string
    }
  | { status: 'server'; attemptTime?: string; observed: boolean }
  | { status: 'unconfirmed' | 'failed'; detail: string }

function isTrialResult(value: unknown): value is TrialResult {
  if (!value || typeof value !== 'object') return false
  const { folder, bytes, files, directories, contentVerified } = value as Partial<TrialResult>
  return (
    typeof folder === 'boolean' &&
    (contentVerified === undefined || typeof contentVerified === 'boolean') &&
    [bytes, files, directories].every(
      (count) => typeof count === 'number' && Number.isInteger(count) && count >= 0,
    )
  )
}

// Validate the wire format only. The server owns chronology and snapshot checks.
export function trialDate(value: string) {
  return value === '0001-01-01T00:00:00Z' ? null : parseBackupTime(value)
}

// The service withholds result when saved evidence cannot be confirmed.
export function confirmedTrialResult(attempt?: TrialAttempt) {
  return attempt?.status === 'succeeded' && trialDate(attempt.time) && isTrialResult(attempt.result)
    ? attempt.result
    : undefined
}

export function trialEvidence(result: unknown) {
  if (!isTrialResult(result)) return 'Result not confirmed'
  if (result.contentVerified === true) return 'SHA-256 matches the original backup.'
  return result.folder
    ? 'Readability and archive structure only. SHA-256 not checked.'
    : 'Readability and file size only. SHA-256 not checked.'
}

// Trial start times are server-generated UTC RFC3339Nano. Removing the Z
// preserves the ordering when one timestamp has optional fractional seconds.
function isLaterAttempt(time: string, previous: string) {
  return time.slice(0, -1) > previous.slice(0, -1)
}

export function BackupTrialRestore({
  planId,
  snapshot,
  folder,
  attempt,
  readOrder,
  disabled,
  stateUnconfirmed,
  onOpenRecoveryKit,
}: {
  planId: string
  snapshot: string
  folder: boolean
  attempt?: TrialAttempt
  readOrder?: TrialReadOrder
  disabled: boolean
  stateUnconfirmed?: boolean
  onOpenRecoveryKit?: () => void
}) {
  const controller = useRef<AbortController>(null)
  const [current, setCurrent] = useState<TrialRequest>()
  const running = current?.status === 'running'

  useEffect(() => () => controller.current?.abort(), [])

  async function run() {
    if (stateUnconfirmed || disabled || running) return
    const task = new AbortController()
    controller.current = task
    setCurrent({ status: 'running' })
    try {
      const route = planRoute('restore', planId, { snapshot, trial: '1' })
      const result = await request<unknown>(route, {}, task.signal)
      if (!isTrialResult(result)) throw new Error('Backup did not return a valid trial result.')
      if (!task.signal.aborted) {
        setCurrent({
          status: 'confirmed',
          result,
          readAtResponse: readOrder?.started(),
          receivedAt: new Date().toISOString(),
          previousAttemptTime: attempt?.time,
        })
      }
    } catch (failure) {
      if (!task.signal.aborted) {
        setCurrent({
          status:
            failure instanceof BackupResponseError && failure.status === 422
              ? 'failed'
              : 'unconfirmed',
          detail: failure instanceof Error ? failure.message : '',
        })
      }
    }
  }

  // Only reads started after the POST response can take over from it.
  const observedAfterResponse =
    current?.status === 'confirmed' &&
    current.readAtResponse !== undefined &&
    readOrder !== undefined &&
    readOrder.applied > current.readAtResponse
  const server =
    current?.status === 'server'
      ? current
      : observedAfterResponse
        ? {
            status: 'server' as const,
            attemptTime: current.previousAttemptTime,
            observed: false,
          }
        : undefined
  const advances = Boolean(
    server && attempt && (!server.attemptTime || isLaterAttempt(attempt.time, server.attemptTime)),
  )
  if (server && (current !== server || advances)) {
    setCurrent(advances ? { status: 'server', attemptTime: attempt?.time, observed: true } : server)
  }

  const response = current?.status === 'confirmed' && !server ? current : undefined
  const showSaved = Boolean(current && !server)
  const visibleAttempt =
    !server || advances || (server.observed && attempt?.time === server.attemptTime)
      ? attempt
      : undefined
  const started = visibleAttempt && trialDate(visibleAttempt.time)
  const confirmedSavedResult = confirmedTrialResult(visibleAttempt)
  const verified = stateUnconfirmed
    ? undefined
    : (response?.result ?? (!current || server ? confirmedSavedResult : undefined))
  return (
    <section
      aria-label="Trial restore"
      className="grid min-w-0 gap-2 rounded-shape-panel bg-surface-container p-4 [overflow-wrap:anywhere]"
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-title-medium font-semibold">
          <Icon name="backup" className="size-7 shrink-0 text-primary" />
          Trial restore
        </h3>
        <Button
          tone="tonal"
          disabled={disabled || stateUnconfirmed}
          aria-disabled={running || undefined}
          onClick={() => void run()}
        >
          Run trial restore
        </Button>
      </header>
      {running && <p role="status">Checking the stored {folder ? 'folder archive' : 'file'}…</p>}
      {(stateUnconfirmed || visibleAttempt || !current || server) && (
        <p role="status" className="text-body-small text-on-surface-variant">
          {stateUnconfirmed && 'Current trial status is unknown. '}
          {visibleAttempt ? (
            <>
              {stateUnconfirmed ? 'Last known trial' : showSaved ? 'Saved trial' : 'Latest trial'}{' '}
              for this version:{' '}
              {visibleAttempt.status === 'succeeded' && !confirmedSavedResult
                ? 'Result not confirmed'
                : trialOutcome[visibleAttempt.status]}{' '}
              {started ? (
                <>
                  · Started <time dateTime={visibleAttempt.time}>{started.toLocaleString()}</time>
                </>
              ) : (
                '· Timestamp unavailable'
              )}
              {stateUnconfirmed
                ? confirmedSavedResult?.contentVerified === true &&
                  ' · SHA-256 matched at that time.'
                : showSaved && confirmedSavedResult && ' · ' + trialEvidence(confirmedSavedResult)}
            </>
          ) : (
            !stateUnconfirmed &&
            (server
              ? 'Current trial success is not confirmed. Run a new trial to check this version.'
              : 'This version has not been tested.')
          )}
        </p>
      )}
      {verified && (
        <div role="status" className={styles.trialReport}>
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip tone={verified.contentVerified === true ? 'success' : 'neutral'}>
              {trialEvidence(verified)}
            </StatusChip>
            <span className="text-body-small text-on-surface-variant">
              Results apply to this server.
            </span>
          </div>
          <p className="font-medium">
            Trial restore passed. Read {verified.bytes.toLocaleString()} bytes
            {verified.folder
              ? ` and checked the archive structure: ${entryCount(verified.files, 'file')}, ${entryCount(verified.directories, 'folder')}.`
              : ' and matched the stored file size.'}
          </p>
          {response && (
            <>
              {' '}
              <span className="text-body-small text-on-surface-variant">
                Response received{' '}
                <time dateTime={response.receivedAt}>
                  {new Date(response.receivedAt).toLocaleString()}
                </time>
                .
              </span>
            </>
          )}
        </div>
      )}
      {verified && onOpenRecoveryKit && (
        <Button className="w-fit" tone="neutral" onClick={onOpenRecoveryKit}>
          Go to recovery kit for this snapshot
        </Button>
      )}
      {(current?.status === 'unconfirmed' || current?.status === 'failed') && (
        <p className="text-error" role="alert">
          {current.status === 'failed'
            ? 'Trial restore failed.'
            : 'This trial result could not be confirmed.'}
          {current.detail && ' ' + current.detail}
        </p>
      )}
      <details className="text-body-small">
        <summary className="cursor-pointer py-3 font-medium">Optional check · How it works</summary>
        <p className="text-body-small text-on-surface-variant">
          {folder ? 'Reads and checks the folder archive' : 'Reads the selected file'} in temporary
          storage on this server. The source and repository stay unchanged. A trial restore is an
          optional check. Downloading a copy does not require one.
        </p>
      </details>
    </section>
  )
}

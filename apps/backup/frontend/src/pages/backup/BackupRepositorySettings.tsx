import { Button, Icon, InfoRow, SelectField } from '@usecloud/ui'
import { useLayoutEffect, useRef, useState } from 'react'

import { type BackupState, type Job, planRoute } from '@/shared/api'

const checkLabels: Record<Job['status'], string> = {
  running: 'In progress',
  succeeded: 'Passed',
  failed: 'Failed',
  interrupted: 'Interrupted',
  cancelled: 'Cancelled',
  skipped: 'Skipped',
}

export function repositoryCheckOutcome(check?: Job) {
  return check ? checkLabels[check.status] : 'Never checked'
}

export function subsetLabel(state: BackupState, stale: boolean) {
  const job = state.jobs?.find((j) => j.kind === 'check-subset')
  if (!job) return
  const { part, time, status } = job
  if (!part || !Number.isInteger(part) || part < 1 || part > 8) return 'Group unknown'
  const op = state.latestOperation
  const confirmed =
    !stale &&
    op?.kind === 'check-subset' &&
    op.part === part &&
    op.status === 'running' &&
    op.startedAt === time
  const outcome =
    status === 'running' && !confirmed
      ? 'Last reported: running'
      : Object.hasOwn(checkLabels, status)
        ? checkLabels[status]
        : 'Unknown'
  const when = new Date(time)
  const date =
    Number.isFinite(when.getTime()) && when.getUTCFullYear() > 1
      ? when.toLocaleString()
      : 'Time unknown'
  return `Group ${part} of 8 · ${outcome}${stale ? ' (last known)' : ''} · ${date}`
}

export function BackupRepositorySettings({
  planId,
  external,
  hasSnapshot,
  check,
  disabled,
  runCheck,
  runSubset,
  subset,
  attempt,
  receipt,
  className,
}: {
  planId: string
  external: boolean
  hasSnapshot: boolean
  check?: Job
  disabled: boolean
  runCheck: () => void
  runSubset: (part: number) => void
  subset?: string
  attempt?: { part: number; error?: string; previous?: string }
  receipt?: Job
  className: string
}) {
  const [part, setPart] = useState('')
  const button = useRef<HTMLButtonElement>(null)
  const feedback = useRef<HTMLDivElement>(null)
  const accepted =
    attempt &&
    !attempt.error &&
    (receipt?.time === attempt.previous || !receipt || receipt.part !== attempt.part)
  const history = (
    <p className="text-body-small text-on-surface-variant">
      {subset ? 'Last partial check · ' + subset : 'No partial check recorded'}
    </p>
  )
  useLayoutEffect(() => {
    if (attempt && button.current?.matches(':focus'))
      feedback.current?.scrollIntoView({ block: 'nearest' })
  }, [attempt, accepted, subset])
  const started = check && new Date(check.time)
  return (
    <section className={className + ' @container'} aria-label="Backup repository">
      <div className="grid gap-4 @min-[38rem]:grid-cols-2">
        <div className="grid content-start justify-items-start gap-3">
          <Icon
            name="storage"
            className="size-12 rounded-full bg-secondary-container p-3 text-on-secondary-container"
          />
          <h2 className="text-title-large font-semibold">Backup repository</h2>
          <p>
            {external
              ? 'Backup stores encrypted snapshots on the configured drive.'
              : 'Backup stores encrypted snapshots in its application data directory.'}{' '}
            Keep a separate copy of the repository. Store the recovery password somewhere secure.
          </p>
          {hasSnapshot && (
            <a
              className="w-fit underline"
              href={'/api/apps/backup/' + planRoute('recovery', planId)}
            >
              Download recovery password
            </a>
          )}
        </div>
        <div className="grid content-start gap-3 rounded-shape-large bg-surface-container p-4">
          <div role="status">
            <dl className="grid gap-2">
              <InfoRow label="Latest repository check" value={repositoryCheckOutcome(check)} />
              {started && Number.isFinite(started.getTime()) && started.getUTCFullYear() > 1 && (
                <InfoRow
                  label="Check started"
                  value={<time dateTime={started.toISOString()}>{started.toLocaleString()}</time>}
                />
              )}
            </dl>
          </div>
          <p className="text-body-small text-on-surface-variant">
            Restic checks repository structure and reads all stored data packs. A restore drill is a
            separate test.
          </p>
          <Button className="w-fit" tone="outlined" disabled={disabled} onClick={runCheck}>
            Check repository integrity
          </Button>
        </div>
      </div>
      <div className="mt-4 grid min-w-0 gap-3 rounded-shape-large bg-surface-container p-1 @min-[16rem]:p-4 @min-[38rem]:grid-cols-2">
        <div className="grid content-start gap-2">
          <h3 className="text-title-medium font-semibold">Partial repository check</h3>
          <p className="text-body-small">
            Restic checks structure and reads one group of data packs. This locks the repository and
            can cause heavy I/O. Group sizes vary. Even eight runs don’t prove a full check or
            restore.
          </p>
        </div>
        <div className="grid min-w-0 content-start gap-2">
          <SelectField
            label="Pack group"
            className="px-1!"
            value={part}
            onChange={(event) => setPart(event.target.value)}
            disabled={disabled}
          >
            <option value="">—</option>
            {Array.from({ length: 8 }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1} / 8
              </option>
            ))}
          </SelectField>
          <div ref={feedback} className="grid min-w-0 gap-2">
            <Button
              ref={button}
              className="px-1!"
              tone="tonal"
              disabled={!part}
              aria-disabled={disabled || !part}
              onClick={() => {
                if (!disabled && part) runSubset(Number(part))
              }}
            >
              {part ? 'Check group ' + part : 'Check group'}
            </Button>
            <div role="status" className="text-body-small">
              {attempt?.error ? (
                <p className="font-semibold text-error">
                  Group {attempt.part} · {attempt.error}
                </p>
              ) : accepted ? (
                <p>Group {attempt.part} · Start accepted. Check Activity for the result.</p>
              ) : (
                <>
                  {history}
                  {receipt?.status === 'failed' && receipt.error && (
                    <p className="text-error">{receipt.error}</p>
                  )}
                </>
              )}
            </div>
          </div>
          {(attempt?.error || accepted) && history}
        </div>
      </div>
    </section>
  )
}

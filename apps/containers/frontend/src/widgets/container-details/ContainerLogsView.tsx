import { useCallback, useMemo, useRef, useState } from 'react'

import { logTail, useContainerLogs } from '@/entities/container'
import {
  ErrorState,
  Icon,
  LoadingState,
  PillButton,
  RetryAction,
  StatusChip,
  TerminalPanel,
} from '@/shared/ui'

import { logLines } from './log-lines'
import { ReadingStatus } from './ReadingStatus'

export function ContainerLogsView({ id }: { id: string }) {
  const query = useContainerLogs(id)
  const heading = useRef<HTMLHeadingElement>(null)
  const reading = useCallback((node: HTMLDivElement | null) => {
    if (!node) return
    return () => {
      if (node.matches(':focus-within')) heading.current?.focus()
    }
  }, [])
  const [filter, setFilter] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const data = query.data
  const lines = useMemo(() => logLines(data?.logs ?? '', filter), [data, filter])
  const current = query.isSuccess && query.fetchStatus === 'idle' && query.isFetchedAfterMount
  return (
    <section aria-label="Container logs" className="min-w-0 space-y-3">
      <h3
        ref={heading}
        tabIndex={-1}
        className="flex items-center gap-2 text-title-medium font-semibold wrap-anywhere"
      >
        <Icon name="dns" className="size-5 shrink-0" />
        Logs · {id}
      </h3>
      {!data ? (
        query.isPaused ? (
          <p role="status">Offline. Logs unavailable.</p>
        ) : query.isPending ? (
          <LoadingState />
        ) : (
          <ErrorState
            action={
              <RetryAction
                onRetry={() => {
                  heading.current?.focus()
                  void query.refetch()
                }}
              />
            }
            message="Failed to load container logs."
          />
        )
      ) : (
        <div ref={reading} className="space-y-3">
          <ReadingStatus label="logs" query={query} />
          <div className="flex flex-wrap items-center gap-2 text-body-small text-on-surface-variant">
            {data.truncated && (
              <span role="status">
                <StatusChip tone="warning">Log response was truncated</StatusChip>
              </span>
            )}
            <span>Requested last {logTail} lines · 1 MiB limit</span>
            {!data.truncated && <span>Older output may be missing.</span>}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1 basis-48 text-body-small">
              Filter returned lines
              <span className="mt-1 flex items-center gap-2 rounded-shape-control bg-surface-container-high px-3 focus-within:outline-2 focus-within:outline-primary">
                <Icon name="search" className="size-5 shrink-0" />
                <input
                  ref={input}
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={128}
                  placeholder="Plain text on this device"
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                  className="min-h-11 w-full min-w-0 bg-transparent text-body-medium text-on-surface outline-none"
                />
              </span>
            </label>
            {filter && (
              <PillButton
                tone="neutral"
                onClick={() => {
                  setFilter('')
                  input.current?.focus()
                }}
              >
                Clear filter
              </PillButton>
            )}
          </div>
          <p role="status" className="text-label-medium text-on-surface-variant">
            {!lines.total
              ? 'No log output.'
              : !lines.count
                ? 'No matching lines.'
                : lines.count + ' of ' + lines.total + ' lines shown.'}
          </p>
          {lines.count > 0 && (
            <TerminalPanel
              tabIndex={0}
              aria-label="Container log output"
              className="max-h-[34dvh] min-h-24 wrap-anywhere whitespace-pre-wrap"
            >
              {lines.text}
            </TerminalPanel>
          )}
          <CopyLines revision={query.dataUpdatedAt} text={lines.text} current={current} />
        </div>
      )}
    </section>
  )
}

function CopyLines({
  text,
  current,
  revision,
}: {
  text: string
  current: boolean
  revision: number
}) {
  const [result, setResult] = useState<{ text: string; revision: number; message: string }>()
  const request = useRef(0)
  const message = result?.revision === revision && result.text === text ? result.message : ''
  const setMessage = (value: string) => setResult({ text, revision, message: value })
  const canCopy = current && !!text
  async function copy() {
    if (!canCopy) return
    const attempt = ++request.current
    try {
      await navigator.clipboard.writeText(text)
      if (attempt === request.current) setMessage('Shown lines copied.')
    } catch {
      if (attempt === request.current)
        setMessage('Clipboard unavailable. Select the shown lines and copy manually.')
    }
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-body-small">
      <p className="flex min-w-0 flex-1 basis-48 gap-2 rounded-shape-panel-inner bg-warning-container p-3 text-on-warning-container">
        <Icon name="info" className="size-5 shrink-0" />
        Logs may contain private data. Check before copying.
      </p>
      <PillButton
        tone={canCopy ? 'primary' : 'neutral'}
        aria-disabled={!canCopy}
        onClick={() => void copy()}
      >
        Copy shown lines
      </PillButton>
      <p role="status" className="basis-full empty:hidden">
        {!current ? 'Refresh successfully before copying.' : message}
      </p>
    </div>
  )
}

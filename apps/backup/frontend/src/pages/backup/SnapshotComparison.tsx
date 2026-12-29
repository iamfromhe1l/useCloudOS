import { usePermission } from '@usecloud/app-sdk/react'
import { Button, StatusChip } from '@usecloud/ui'
import { useLayoutEffect, useRef, useState } from 'react'

import { canCheck, compareContents } from './compareContents'
import {
  type ComparedPage,
  comparePage,
  ComparisonError,
  type CurrentFile,
  eligiblePage,
} from './comparePage'
import type { SnapshotEntry } from './SnapshotEntries'

const labels = {
  same_size: 'Same size',
  size_changed: 'Size changed',
  type_changed: 'Type changed',
  missing: 'Missing',
  unknown: 'Unknown',
}
export function SizeComparison({ saved, current }: { saved: number; current: CurrentFile }) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-2 text-body-small wrap-anywhere">
      <StatusChip
        tone={current.status === 'same_size' || current.status === 'unknown' ? 'neutral' : 'info'}
      >
        {labels[current.status]}
      </StatusChip>
      {'currentSize' in current && (
        <span className="tabular-nums">
          {saved.toLocaleString()} → {current.currentSize.toLocaleString()} bytes
        </span>
      )}
    </span>
  )
}

type Observation = Awaited<ReturnType<typeof compareContents>>
type Result = {
  check?: { name: string; result?: Observation; cancelled?: boolean }
  rows?: Map<string, CurrentFile>
  pending?: boolean
  message?: string
}
export function useSnapshotComparison(
  page: ComparedPage | undefined,
  selection: ReadonlyMap<string, number>,
) {
  const read = usePermission('storage.shared.read')
  const run = usePermission('background.run')
  const scope = page && read && run && eligiblePage(page) ? JSON.stringify(page) : undefined
  const [state, setState] = useState<Result>({})
  const trigger = useRef<HTMLButtonElement>(null)
  const active = useRef<AbortController | null>(null)
  useLayoutEffect(() => {
    setState({})
    return () => {
      active.current?.abort()
      active.current = null
    }
  }, [scope, selection])
  if (!scope || !page) return {}
  function cancel() {
    active.current?.abort()
    active.current = null
    setState(
      state.check
        ? { rows: state.rows, check: { name: state.check.name, cancelled: true } }
        : { message: 'Comparison cancelled.' },
    )
  }
  async function start(target: ComparedPage, name?: string, origin?: HTMLButtonElement) {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setState(name ? { rows: state.rows, check: { name } } : { pending: true })
    function fail(message: string) {
      if (origin?.matches(':focus')) trigger.current?.focus()
      setState({ message })
    }
    const timeout = window.setTimeout(() => {
      if (active.current !== controller) return
      controller.abort()
      active.current = null
      fail('Comparison timed out.')
    }, 30000)
    try {
      if (name) {
        const result = await compareContents(target, name, state.rows?.get(name), controller.signal)
        if (active.current === controller) setState({ rows: state.rows, check: { name, result } })
        return
      }
      const rows = await comparePage(target, controller.signal)
      if (active.current === controller) setState({ rows })
    } catch (error) {
      if (active.current === controller)
        fail(error instanceof ComparisonError ? error.message : 'Comparison unavailable.')
    } finally {
      window.clearTimeout(timeout)
      if (active.current === controller) active.current = null
    }
  }
  const busy = state.check && !state.check.result && !state.check.cancelled
  return {
    rows: state.rows,
    content: (entry: SnapshotEntry) => {
      const { name } = entry
      if (!canCheck(page.identity, entry, state.rows?.get(name))) return null
      const check = state.check?.name === name ? state.check : undefined
      const result = check?.result
      const pending = busy && !!check
      const label = pending ? 'Cancel check' : result ? 'Check again' : 'Check contents'
      return (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            tone="quiet"
            disabled={!!busy && !pending}
            aria-label={label + ': ' + name}
            onClick={(e) => (pending ? cancel() : void start(page, name, e.currentTarget))}
          >
            {label}
          </Button>
          <span role="status" className="grid min-w-0 gap-1 text-body-small wrap-anywhere">
            {pending
              ? 'Checking contents…'
              : check?.cancelled
                ? 'Check cancelled.'
                : result && (
                    <>
                      <StatusChip
                        tone={
                          result.status === 'match'
                            ? 'info'
                            : result.status === 'different'
                              ? 'warning'
                              : 'neutral'
                        }
                      >
                        {result.status === 'match'
                          ? 'Contents match'
                          : result.status === 'different'
                            ? 'Contents differ'
                            : 'Could not verify'}
                      </StatusChip>
                      <time dateTime={result.observedAt}>
                        Checked {new Date(result.observedAt).toLocaleString()}
                      </time>
                    </>
                  )}
          </span>
        </div>
      )
    },
    controls: (
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-shape-large bg-surface-container-high p-4">
        <div className="grid min-w-0 flex-1 basis-48 gap-1 wrap-anywhere">
          <span className="text-title-medium font-semibold">Snapshot → Now · This page</span>
          <span role="status" className="text-body-small text-on-surface-variant">
            {state.pending
              ? 'Checking file sizes…'
              : (state.message ??
                (state.rows
                  ? state.check
                    ? 'File sizes for this page. Content checks apply to one file only.'
                    : 'Contents were not compared.'
                  : 'File sizes only. No files will be changed.'))}
          </span>
        </div>
        <Button
          ref={trigger}
          aria-disabled={!!busy}
          tone={state.pending ? 'outlined' : 'tonal'}
          onClick={() => (state.pending ? cancel() : void start(page))}
        >
          {state.pending
            ? 'Cancel comparison'
            : state.rows
              ? 'Compare again'
              : 'Compare with Shared'}
        </Button>
      </div>
    ),
  }
}

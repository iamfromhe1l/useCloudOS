import { usePermission } from '@usecloud/app-sdk/react'
import { Button, StatusChip } from '@usecloud/ui'
import { useLayoutEffect, useRef, useState } from 'react'

import {
  type ComparedPage,
  comparePage,
  ComparisonError,
  type CurrentFile,
  eligiblePage,
} from './comparePage'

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

type Result = { rows?: Map<string, CurrentFile>; pending?: boolean; message?: string }
export function useSnapshotComparison(
  page: ComparedPage | undefined,
  selection: ReadonlyMap<string, number>,
) {
  const read = usePermission('storage.shared.read')
  const run = usePermission('background.run')
  const scope = page && read && run && eligiblePage(page) ? JSON.stringify(page) : undefined
  const [state, setState] = useState<Result>({})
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
    setState({ message: 'Comparison cancelled.' })
  }
  async function start(target: ComparedPage) {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setState({ pending: true })
    const timeout = window.setTimeout(() => {
      if (active.current !== controller) return
      controller.abort()
      active.current = null
      setState({ message: 'Comparison timed out.' })
    }, 30000)
    try {
      const rows = await comparePage(target, controller.signal)
      if (active.current === controller) setState({ rows })
    } catch (error) {
      if (active.current === controller)
        setState({
          message: error instanceof ComparisonError ? error.message : 'Comparison unavailable.',
        })
    } finally {
      window.clearTimeout(timeout)
      if (active.current === controller) active.current = null
    }
  }
  return {
    rows: state.rows,
    controls: (
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-shape-large bg-surface-container-high p-4">
        <div className="grid min-w-0 flex-1 basis-48 gap-1 wrap-anywhere">
          <span className="text-title-medium font-semibold">Snapshot → Now · This page</span>
          <span role="status" className="text-body-small text-on-surface-variant">
            {state.pending
              ? 'Checking file sizes…'
              : (state.message ??
                (state.rows
                  ? 'Contents were not compared.'
                  : 'File sizes only. No files will be changed.'))}
          </span>
        </div>
        <Button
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

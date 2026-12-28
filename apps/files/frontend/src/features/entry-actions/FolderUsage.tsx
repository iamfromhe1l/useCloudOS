import { PillButton } from '@usecloud/ui'
import { useLayoutEffect, useRef, useState } from 'react'

import { formatBytes } from '@/entities/file-entry'

import { decodeUsage, safeFolder, type Totals } from './folder-usage'

const messages = {
  limit: 'Too many entries or folder levels to count.',
  timeout: 'The calculation took too long.',
  changed: 'The folder changed during calculation.',
  unsupported: 'Some entries cannot be counted safely.',
  unavailable: 'Folder size is unavailable.',
  busy: 'Another calculation is running.',
  denied: 'Access unavailable. Refresh the folder to check access.',
  cancelled: 'Calculation cancelled.',
  loading: 'Calculating…',
}
type Result = Totals | keyof typeof messages

// Keep a single read across panel/dialog reflow, scoped to this details selection.
export function useFolderUsage({
  selection,
  path,
  hidden,
  navigate,
}: {
  selection: string
  path?: string
  hidden: boolean
  navigate: (path: string) => void
}) {
  const scope =
    path && safeFolder(path, hidden) ? JSON.stringify([selection, path, hidden]) : undefined
  const active = useRef<AbortController | null>(null)
  const [state, setState] = useState<{ scope?: string; result?: Result }>({})
  if (state.scope !== scope) setState({ scope })
  const result = state.result
  const setResult = (result: Result) => setState({ scope, result })
  useLayoutEffect(
    () => () => {
      active.current?.abort()
      active.current = null
    },
    [scope],
  )
  async function calculate() {
    if (!scope || !path) return
    if (active.current) {
      active.current.abort()
      active.current = null
      setResult('cancelled')
      return
    }
    const controller = new AbortController()
    active.current = controller
    setResult('loading')
    const query = new URLSearchParams({ path, hidden: hidden ? '1' : '0' })
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)])
    let next: Result = 'unavailable'
    try {
      const response = await fetch('/api/apps/files/folder-usage?' + query, {
        signal,
        cache: 'no-store',
        redirect: 'error',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      })
      if (response.status === 401 || response.status === 403) next = 'denied'
      else if (response.status === 429) next = 'busy'
      else if (response.status === 200) next = decodeUsage(await response.json(), path, hidden)
    } catch {
      if (signal.aborted) next = 'timeout'
    }
    if (active.current === controller) {
      active.current = null
      setResult(next)
    }
  }
  if (!scope || !path) return undefined
  const totals = typeof result === 'object' ? result : undefined
  return (
    <div className="grid min-w-0 gap-2 wrap-anywhere">
      <PillButton
        tone={totals ? 'neutral' : 'primary'}
        className="mt-1 justify-self-start"
        onClick={() => void calculate()}
      >
        {result === 'loading'
          ? 'Cancel'
          : totals
            ? 'Recalculate'
            : result
              ? 'Retry'
              : 'Calculate size'}
      </PillButton>
      <div role="status" className="text-body-small">
        {typeof result === 'string'
          ? messages[result]
          : totals && (
              <div className="grid gap-2 rounded-shape-medium bg-secondary-container p-3 text-on-secondary-container">
                <strong className="text-title-large tabular-nums">
                  {formatBytes(totals.bytes)}
                </strong>
                <div className="flex flex-wrap gap-2">
                  {[
                    totals.files + ' ' + (totals.files === 1 ? 'file' : 'files'),
                    totals.folders + ' ' + (totals.folders === 1 ? 'folder' : 'folders'),
                  ].map((label) => (
                    <span
                      key={label}
                      className="rounded-shape-pill bg-surface px-2 py-1 text-label-medium text-on-surface"
                    >
                      {label}
                    </span>
                  ))}
                </div>
              </div>
            )}
      </div>
      <p className="text-body-small text-on-surface-variant">
        Logical size · Hidden items {hidden ? 'included' : 'excluded'}
        {totals && '. Hard links count per entry.'}
      </p>
      {totals && totals.largest.length > 0 && (
        <div>
          <h4 className="text-label-medium font-semibold">Largest subfolders</h4>
          <ul className="mt-2 divide-y divide-outline-variant">
            {totals.largest.map(({ name, bytes }) => (
              <li key={name}>
                <button
                  type="button"
                  className="flex min-h-11 w-full min-w-0 flex-wrap items-center justify-between gap-1 rounded-shape-row px-1 py-2 text-start text-primary hover:bg-surface-container-highest focus-visible:outline-offset-[-2px]"
                  onClick={() => navigate(path + '/' + name)}
                >
                  <bdi className="min-w-0 wrap-anywhere">{name}</bdi>
                  <span className="text-label-medium text-on-surface-variant tabular-nums">
                    {formatBytes(bytes)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

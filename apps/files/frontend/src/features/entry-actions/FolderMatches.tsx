import { PillButton } from '@usecloud/ui'
import { useLayoutEffect, useRef, useState } from 'react'

import { formatBytes } from '@/entities/file-entry'

import { findMatches, type MatchResult } from './folder-matches'
import { safeFolder } from './folder-usage'
import { MatchFolder } from './MatchFolder'

const messages = {
  loading: 'Checking…',
  limit: 'Check limit reached. Try a smaller folder.',
  changed: 'Files changed. Check again.',
  unsupported: 'Some items can’t be checked.',
  unavailable: 'Can’t check this folder.',
  denied: 'Access denied. Refresh the folder.',
  busy: 'Another check is running.',
  timeout: 'Check timed out. Try a smaller folder.',
  cancelled: 'Check stopped.',
}
type Result = MatchResult | 'loading'
function summary(result: Result) {
  if (typeof result === 'string') return messages[result]
  const n = result.groups.length
  if (!n) return result.files ? 'No matches in this check.' : 'No files in scope.'
  return (
    n + (n === 1 ? ' group' : ' groups') + ' · ' + formatBytes(result.duplicateBytes) + ' repeated'
  )
}

// Owned by FileList so switching between the inspector and dialog never starts another read.
export function useFolderMatches(path: string | undefined, hidden: boolean, selection: string) {
  const scope =
    path && safeFolder(path, hidden) ? JSON.stringify([selection, path, hidden]) : undefined
  const button = useRef<HTMLButtonElement>(null)
  const active = useRef<AbortController | null>(null)
  const [state, set] = useState<{ scope?: string; result?: Result }>({})
  if (state.scope !== scope) set({ scope })
  const { result } = state
  useLayoutEffect(() => {
    function stop() {
      active.current?.abort()
      active.current = null
    }
    function offline() {
      stop()
      set((prev) => (prev.result ? { scope, result: 'unavailable' } : prev))
    }
    window.addEventListener('offline', offline)
    return () => {
      window.removeEventListener('offline', offline)
      stop()
    }
  }, [scope])
  if (!scope || !path) return
  async function check(folder: string) {
    if (active.current) {
      active.current.abort()
      active.current = null
      set({ scope, result: 'cancelled' })
      return
    }
    if (!navigator.onLine) {
      set({ scope, result: 'unavailable' })
      return
    }
    const controller = new AbortController()
    active.current = controller
    set({ scope, result: 'loading' })
    const next = await findMatches(folder, hidden, controller.signal)
    if (active.current !== controller) return
    active.current = null
    set({ scope, result: next })
  }
  const totals = typeof result === 'object' ? result : undefined
  return (
    <section
      aria-label="Identical files"
      className="grid min-w-0 gap-2 rounded-shape-panel-inner bg-surface-container p-3 text-body-small wrap-anywhere max-[360px]:-mx-2 max-[360px]:px-2"
    >
      <PillButton
        ref={button}
        tone="tonal"
        className="justify-self-start max-[360px]:px-1"
        onClick={() => void check(path)}
      >
        {result === 'loading' ? 'Cancel check' : 'Find identical files'}
      </PillButton>
      <p className="text-on-surface-variant">
        Shared / <bdi className="whitespace-pre-wrap">{path}</bdi> ·{' '}
        {hidden ? 'Includes hidden files' : 'Skips hidden files'}
      </p>
      <div role="status" aria-atomic="true" className="empty:sr-only">
        {result && <strong className="text-title-medium tabular-nums">{summary(result)}</strong>}
      </div>
      {totals && totals.groups.length > 0 && (
        <MatchFolder
          hidden={hidden}
          denied={() => {
            set({ scope, result: 'denied' })
            button.current?.focus()
          }}
        >
          {(open) => (
            <>
              <p>{totals.files} files checked. Logical size only. Disk use may differ.</p>
              {totals.groups.map(({ size, paths }) => (
                <details
                  key={paths[0]}
                  className="min-w-0 rounded-shape-row bg-surface px-2 max-[360px]:px-1"
                >
                  <summary className="min-h-11 cursor-pointer py-3 text-label-large font-semibold text-primary focus-visible:outline-offset-[-2px]">
                    {paths.length} files · {formatBytes(size)} each
                  </summary>
                  <ul className="divide-y divide-outline-variant">
                    {paths.map((name) => (
                      <li key={name} className="grid min-w-0 gap-1 py-2">
                        <bdi className="min-w-0 wrap-anywhere whitespace-pre-wrap">{name}</bdi>
                        {open({ path: name, size, kind: 'file' })}
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
            </>
          )}
        </MatchFolder>
      )}
      <details>
        <summary className="min-h-11 cursor-pointer py-3 text-label-large text-primary">
          Check limits
        </summary>
        <p>
          Up to 1,000 files, 128 MiB read, 50 groups and 10 seconds. Same size and SHA-256 at check
          time. Reads may update access times.
        </p>
      </details>
    </section>
  )
}

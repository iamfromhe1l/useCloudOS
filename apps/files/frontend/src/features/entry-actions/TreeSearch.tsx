import { PillButton } from '@usecloud/ui'
import { useLayoutEffect, useRef, useState } from 'react'

import { formatBytes } from '@/entities/file-entry'

import { readEntryReport } from './entry-report'
import { safeFolder } from './folder-usage'
import type { Target } from './match-folder'
import { MatchFolder } from './MatchFolder'
import { treeResults, validTerm } from './tree-search'

const messages = {
  idle: '',
  pending: 'Searching…',
  cancelled: 'Search cancelled.',
  denied: 'Access denied.',
  busy: 'Another check is running.',
  timeout: 'Search timed out. Choose a smaller folder.',
  incomplete: 'Search incomplete. Try a smaller folder or a more specific name.',
  unavailable: 'Search unavailable. Check this folder and try again.',
  invalid: 'Enter a name up to 100 bytes without slashes or control characters.',
}
export function TreeSearch({ root }: { root: string }) {
  const [q, change] = useState('')
  const [result, set] = useState<Target[] | keyof typeof messages>('idle')
  const active = useRef<AbortController | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const results = useRef<HTMLDivElement>(null)
  function withdraw(reason: 'denied' | 'unavailable') {
    // :focus-within also works inside the Files shadow root.
    if (results.current?.matches(':focus-within')) input.current?.focus()
    set(reason)
  }
  useLayoutEffect(() => {
    function clear() {
      active.current?.abort()
      active.current = null
    }
    function reset() {
      clear()
      withdraw('unavailable')
    }
    window.addEventListener('offline', reset)
    return () => {
      clear()
      window.removeEventListener('offline', reset)
    }
  }, [])
  if (!safeFolder(root, false)) return null
  function cancel() {
    active.current?.abort()
    active.current = null
    set('cancelled')
    input.current?.focus()
  }
  async function submit() {
    if (active.current) {
      cancel()
      return
    }
    if (!validTerm(q)) {
      set('invalid')
      input.current?.focus()
      return
    }
    const request = new AbortController()
    active.current = request
    set('pending')
    const query = new URLSearchParams({ path: root, q, hidden: '0', limit: '100' })
    const value = await readEntryReport('tree-search', query, request.signal, (data) =>
      treeResults(data, root, q),
    )
    if (request.signal.aborted) return
    active.current = null
    set(value)
  }
  return (
    <details
      className="min-w-0 rounded-shape-panel-inner bg-surface p-2 text-body-small wrap-anywhere"
      onToggle={(e) => {
        if (!e.currentTarget.open) {
          active.current?.abort()
          active.current = null
          set('idle')
        }
      }}
    >
      <summary className="cursor-pointer py-3 text-label-large font-semibold text-primary">
        Search including subfolders
      </summary>
      <form
        className="grid min-w-0 gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <p>
          Shared / <bdi className="whitespace-pre-wrap">{root}</bdi> · Hidden items excluded
        </p>
        <label className="grid min-w-0 gap-1">
          File or folder name
          <input
            ref={input}
            className="min-h-11 min-w-0 rounded-shape-row bg-surface-container px-2 text-body-medium"
            maxLength={100}
            value={q}
            onChange={(e) => {
              active.current?.abort()
              active.current = null
              change(e.target.value)
              set('idle')
            }}
          />
        </label>
        <PillButton
          type="submit"
          tone="primary"
          className="max-w-full justify-self-start whitespace-normal"
        >
          {result === 'pending' ? 'Cancel search' : 'Search tree'}
        </PillButton>
      </form>
      <div role="status" className="my-2 empty:hidden">
        {Array.isArray(result)
          ? result.length
            ? result.length + ' found'
            : 'No matching names.'
          : messages[result]}
      </div>
      {Array.isArray(result) && result.length > 0 && (
        <div ref={results}>
          <MatchFolder hidden={false} denied={() => withdraw('denied')}>
            {(open) => (
              <ul className="grid min-w-0 gap-2">
                {result.map((hit) => (
                  <li
                    key={hit.path}
                    className="grid min-w-0 gap-2 rounded-shape-row bg-surface-container p-2"
                  >
                    <bdi className="text-body-medium whitespace-pre-wrap">
                      {hit.path.slice(root.length + 1)}
                    </bdi>
                    <span>{hit.kind === 'directory' ? 'Folder' : formatBytes(hit.size)}</span>
                    {open(hit)}
                  </li>
                ))}
              </ul>
            )}
          </MatchFolder>
        </div>
      )}
    </details>
  )
}

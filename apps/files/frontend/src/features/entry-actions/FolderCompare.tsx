import { PillButton } from '@usecloud/ui'
import { useLayoutEffect, useRef, useState } from 'react'

import { Destination, type FileEntry } from '@/entities/file-entry'

import { ComparisonResults } from './ComparisonResults'
import { compareFolders, type Outcome, type Scope, separate } from './folder-compare'
import { safeFolder } from './folder-usage'

const messages = {
  loading: 'Comparing…',
  limit: 'Limit reached. Choose smaller folders.',
  changed: 'Files changed. Check again.',
  unsupported: 'Some items can’t be compared.',
  unavailable: 'Comparison unavailable.',
  denied: 'Access denied. Refresh the folder.',
  busy: 'Another check is running.',
  timeout: 'Timed out. Try smaller folders.',
  cancelled: 'Comparison stopped.',
}

export function FolderCompare({ entry, hidden }: { entry: FileEntry; hidden: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <section
      aria-label="Folder comparison"
      className="mt-3 grid min-w-0 gap-3 rounded-shape-panel-inner bg-surface-container p-3 text-body-small wrap-anywhere max-[360px]:-mx-2 max-[360px]:px-2"
    >
      <PillButton
        tone="tonal"
        aria-expanded={open}
        className="justify-self-start max-[360px]:px-1"
        onClick={() => setOpen(!open)}
      >
        Compare folders
      </PillButton>
      {open && <Selection entry={entry} hidden={hidden} />}
    </section>
  )
}

function Selection({ entry, hidden }: { entry: FileEntry; hidden: boolean }) {
  const [right, choose] = useState('')
  const [mode, setMode] = useState<Scope['mode']>('metadata')
  const heading = useRef<HTMLParagraphElement>(null)
  const left = entry.path
  const scope = { left, right, hidden, mode }
  function select(path: string) {
    choose(path)
    heading.current?.focus()
  }
  return (
    <>
      <p ref={heading} tabIndex={-1} className="text-label-large text-on-surface-variant">
        Shared · {hidden ? 'Includes hidden items' : 'Skips hidden items'}
      </p>
      <p>
        <strong>Left</strong> · <bdi className="whitespace-pre-wrap">{left}</bdi>
      </p>
      {!right ? (
        <>
          <strong>Choose the right folder</strong>
          <Destination
            items={[entry]}
            review={select}
            comparison={{
              hidden,
              safe: (path) => safeFolder(path, hidden),
              separate: (path) => separate({ ...scope, right: path }),
            }}
          />
        </>
      ) : (
        <>
          <p>
            <strong>Right</strong> · <bdi className="whitespace-pre-wrap">{right}</bdi>
          </p>
          <PillButton
            tone="quiet"
            className="justify-self-start max-[360px]:px-1"
            onClick={() => select('')}
          >
            Change folder
          </PillButton>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-label-large">
            <input
              type="checkbox"
              className="size-5 shrink-0 accent-primary"
              checked={mode === 'content'}
              onChange={(e) => setMode(e.target.checked ? 'content' : 'metadata')}
            />
            Check contents
          </label>
          <p>
            {mode === 'content'
              ? 'Reads equal-size files, up to 128 MiB total.'
              : 'Names, types and sizes only. Same size doesn’t mean same content.'}
          </p>
          <details>
            <summary className="min-h-11 cursor-pointer py-3 text-label-large text-primary">
              Limits
            </summary>
            Both trees together · 1,000 files, 10,000 entries, 32 folder levels, 256 differences and
            10 seconds. Reads may update access times.
          </details>
          <Check key={mode} scope={scope} />
        </>
      )}
    </>
  )
}

function Check({ scope }: { scope: Scope }) {
  const button = useRef<HTMLButtonElement>(null)
  const [result, set] = useState<Outcome | 'loading'>()
  const active = useRef<AbortController | null>(null)
  function stop() {
    active.current?.abort()
    active.current = null
  }
  useLayoutEffect(() => {
    function offline() {
      stop()
      set('unavailable')
    }
    window.addEventListener('offline', offline)
    return () => {
      window.removeEventListener('offline', offline)
      stop()
    }
  }, [])
  async function run() {
    if (active.current) {
      stop()
      set('cancelled')
      return
    }
    if (!navigator.onLine) {
      set('unavailable')
      return
    }
    const controller = new AbortController()
    active.current = controller
    set('loading')
    const next = await compareFolders(scope, controller.signal)
    if (controller !== active.current) return
    active.current = null
    set(next)
  }
  return (
    <>
      <PillButton
        ref={button}
        tone="primary"
        className="justify-self-start max-[360px]:px-1"
        onClick={() => void run()}
      >
        {result === 'loading' ? 'Cancel' : 'Compare'}
      </PillButton>
      <div
        role="status"
        aria-atomic="true"
        className="text-title-medium font-semibold tabular-nums empty:sr-only"
      >
        {typeof result === 'string'
          ? messages[result]
          : result &&
            (result.differences.length === 1
              ? '1 difference'
              : result.differences.length + ' differences')}
      </div>
      {result && typeof result === 'object' && (
        <ComparisonResults
          report={result}
          scope={scope}
          denied={() => {
            set('denied')
            button.current?.focus()
          }}
        />
      )}
    </>
  )
}

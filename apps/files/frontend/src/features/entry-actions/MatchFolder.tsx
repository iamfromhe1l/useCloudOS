import { PillButton } from '@usecloud/ui'
import { createContext, type ReactNode, useContext, useLayoutEffect, useRef, useState } from 'react'

import { parent } from '@/entities/file-entry'

import { type Listing, readFolder, type Target } from './match-folder'

export const BrowseFolder = createContext<((path: string) => void) | null>(null)
const messages = {
  missing: 'No longer listed here.',
  changed: 'The item has changed.',
  large: 'Too many items to confirm this path.',
  unavailable: 'Can’t verify this folder.',
  denied: 'Access denied.',
}
type Open = (target: Target, side?: 'Left' | 'Right') => ReactNode
type View = { target: Target; filtered: boolean; listing?: Listing }
const button = 'max-w-full justify-self-start whitespace-normal max-[360px]:px-1'

// Keep the results mounted so the exact trigger, filter and disclosure survive Back.
export function MatchFolder({
  hidden,
  denied,
  children,
}: {
  hidden: boolean
  denied: () => void
  children: (open: Open) => ReactNode
}) {
  const browse = useContext(BrowseFolder)
  const [view, set] = useState<View>()
  const active = useRef<AbortController | null>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const back = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => () => active.current?.abort(), [])
  const showing = !!view
  useLayoutEffect(() => {
    if (showing) back.current?.focus()
    else if (trigger.current) {
      trigger.current.focus()
      trigger.current = null
    }
  }, [showing])
  async function open(target: Target, filtered: boolean) {
    const controller = new AbortController()
    active.current = controller
    set({ target, filtered })
    if (filtered) back.current?.focus()
    const listing = await readFolder(target, hidden, filtered, controller.signal)
    if (controller.signal.aborted) return
    active.current = null
    if (listing === 'denied') {
      denied()
      return
    }
    set({ target, filtered, listing })
  }
  function close() {
    active.current?.abort()
    active.current = null
    set(undefined)
  }
  const result = view?.listing
  useLayoutEffect(() => {
    const node = back.current
    if (result && node?.matches(':focus')) node.scrollIntoView({ block: 'start' })
  }, [result])
  return (
    <>
      <div hidden={showing} className={showing ? '' : 'grid min-w-0 gap-2'}>
        {children((target, side) => {
          const label = side ? 'Show in folder · ' + side : 'Show in folder'
          return (
            <PillButton
              tone="tonal"
              className={button}
              aria-label={label + ' · ' + target.path}
              onClick={(e) => {
                trigger.current = e.currentTarget
                void open(target, false)
              }}
            >
              {label}
            </PillButton>
          )
        })}
      </div>
      {view && (
        <section
          aria-label="Containing folder"
          className="grid min-w-0 gap-2 rounded-shape-row bg-surface p-2 wrap-anywhere max-[360px]:px-1"
        >
          <PillButton ref={back} tone="quiet" className={button} onClick={close}>
            {result ? 'Back to results' : 'Cancel'}
          </PillButton>
          <h4 className="text-title-medium font-semibold">
            Shared / <bdi className="whitespace-pre-wrap">{parent(view.target.path)}</bdi>
          </h4>
          <p role="status">
            {!result
              ? 'Checking folder…'
              : typeof result === 'string'
                ? messages[result]
                : view.filtered
                  ? 'Filtered by name · Current listing'
                  : 'Current listing'}
          </p>
          {result === 'large' && !view.filtered && (
            <PillButton
              className={button}
              tone="primary"
              onClick={() => void open(view.target, true)}
            >
              Filter by name
            </PillButton>
          )}
          {typeof result === 'object' && (
            <>
              <div className="grid min-w-0 gap-1 rounded-shape-row bg-secondary-container p-2 text-on-secondary-container">
                <strong>
                  <bdi className="whitespace-pre-wrap">{result.selected.name}</bdi>
                </strong>
                <span>
                  {result.selected.kind === 'directory'
                    ? 'Folder'
                    : result.selected.size.toLocaleString() + ' B'}
                </span>
              </div>
              <p>Contents may have changed.</p>
              {browse && (
                <PillButton
                  className={button}
                  tone="primary"
                  onClick={() => browse(parent(view.target.path))}
                >
                  Browse folder
                </PillButton>
              )}
              {result.others.length > 0 && (
                <details>
                  <summary className="min-h-11 cursor-pointer py-3 text-label-large text-primary">
                    Other items · {result.others.length}
                  </summary>
                  <ul className="divide-y divide-outline-variant">
                    {result.others.map((e) => (
                      <li key={e.path} className="py-2">
                        <bdi className="whitespace-pre-wrap">{e.name}</bdi>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}
        </section>
      )}
    </>
  )
}

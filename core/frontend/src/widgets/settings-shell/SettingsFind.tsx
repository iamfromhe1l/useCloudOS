import { useCallback, useLayoutEffect, useRef, useState } from 'react'

import { Icon, PillButton, TextField, TonalSurface } from '@/shared/ui'

import { findSettings } from './settings-tasks'

export function SettingsFind({
  admin,
  compact,
  choose,
}: {
  admin: boolean
  compact: boolean
  choose: (section: string, view?: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState<string | null>(null)
  const visible = query !== null
  useLayoutEffect(() => {
    if (visible) {
      dialog.current?.showModal()
      input.current?.focus()
    }
  }, [visible])
  const matches = findSettings(query ?? '', admin)
  // React detaches the ref before removing a result. Only recover focus
  // from that exact button while the dialog is still open.
  const keepFocus = useCallback((button: HTMLButtonElement | null) => {
    if (!button) return
    return () => {
      if (dialog.current?.open && document.activeElement === button) input.current?.focus()
    }
  }, [])
  function dismiss() {
    // The native close event is queued and can arrive after a new Enter.
    dialog.current?.close()
    setQuery(null)
  }
  function open(task: (typeof matches)[number]) {
    dismiss()
    choose(task.id, task.view)
  }
  return (
    <>
      <PillButton
        iconOnly={compact}
        data-settings-find=""
        tone="neutral"
        aria-haspopup="dialog"
        aria-label="Find settings"
        className="shrink-0"
        onClick={() => setQuery('')}
      >
        <Icon name="search" className="size-5" />
        {!compact && 'Find settings'}
      </PillButton>
      {visible && (
        <dialog
          ref={dialog}
          aria-label="Find settings"
          className="mx-auto mt-[5dvh] mb-auto max-h-[90dvh] w-[min(28rem,94vw)] max-w-none rounded-shape-window bg-surface text-on-surface backdrop:bg-black/45"
          onCancel={(event) => {
            event.preventDefault()
            dismiss()
          }}
        >
          <TonalSurface className="space-y-3 [overflow-wrap:anywhere] max-[320px]:px-2!">
            <TextField
              ref={input}
              label="Find settings"
              value={query}
              maxLength={80}
              autoComplete="off"
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return
                if (e.key === 'Enter' && matches.length === 1) open(matches[0]!)
              }}
            />
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span role="status" className="text-body-small text-on-surface-variant">
                {matches.length
                  ? matches.length === 1
                    ? '1 destination'
                    : matches.length + ' destinations'
                  : 'No matches. Try a section name.'}
              </span>
              <PillButton tone="quiet" onClick={dismiss}>
                Close
              </PillButton>
            </div>
            <ul className="space-y-1">
              {matches.map((task) => (
                <li key={task.title}>
                  <button
                    ref={keepFocus}
                    type="button"
                    className="flex w-full min-w-0 items-center gap-3 rounded-shape-panel-inner bg-surface-container-high p-3 text-left hover:bg-secondary-container focus-visible:outline-offset-[-3px] max-[220px]:p-1"
                    onClick={() => open(task)}
                  >
                    <Icon
                      name={task.icon}
                      className="size-5 shrink-0 text-primary max-[220px]:hidden"
                    />
                    <span className="min-w-0">
                      <span className="block text-body-small text-on-surface-variant">
                        {task.label}
                      </span>
                      <span className="text-title-medium font-semibold">{task.title}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </TonalSurface>
        </dialog>
      )}
    </>
  )
}

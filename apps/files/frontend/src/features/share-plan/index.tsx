import { Icon, PillButton, StatusChip, TextField } from '@usecloud/ui'
import { Dialog } from '@usecloud/ui/overlays'
import { useCallback, useRef, useState } from 'react'

import { project, suggest } from './plan'
import { useFolderCheck } from './use-folder-check'

export function SharePlan({
  path,
  portal,
  close,
  restore,
}: {
  path: string
  portal: HTMLElement
  close: () => void
  restore: () => void
}) {
  const panel = useRef<HTMLDivElement>(null)
  const checkButton = useRef<HTMLButtonElement>(null)
  const disclosure = useCallback(
    (node: HTMLDetailsElement | null) => () => {
      if (node?.matches(':focus-within')) checkButton.current?.focus()
    },
    [],
  )
  const [name, setName] = useState(() => suggest(path))
  const { state, recheck } = useFolderCheck(path)
  const plan = project(name)
  const ready = state === 'Read confirmed'
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <Dialog.Portal container={portal}>
        <Dialog.Overlay className="fixed inset-0 z-90 bg-scrim/60" />
        <Dialog.Content
          ref={panel}
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            panel.current?.querySelector('input')?.focus()
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            restore()
          }}
          className="fixed top-1/2 left-1/2 z-100 flex max-h-[92dvh] w-[min(92vw,32rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 overflow-y-auto rounded-shape-overlay border border-outline-variant bg-surface-container-high p-4 text-on-surface"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Dialog.Title className="text-title-large wrap-anywhere">Network share</Dialog.Title>
            <StatusChip tone="warning">Not enabled</StatusChip>
          </div>
          <Dialog.Description className="text-body-small text-on-surface-variant">
            Planning only · Read-only SMB · No guests
          </Dialog.Description>
          <div className="-mx-1.5 shrink-0 space-y-3 px-1.5 py-1.5">
            <div className="flex flex-wrap items-center gap-2 rounded-shape-panel bg-surface-container p-3">
              <Icon name="folder" className="size-5 shrink-0 text-primary" />
              <div className="min-w-0 flex-1 basis-36">
                <p className="text-body-small text-on-surface-variant">Shared storage</p>
                <bdi className="text-label-large wrap-anywhere whitespace-pre-wrap">{path}</bdi>
              </div>
              <div role="status">
                <StatusChip
                  tone={ready ? 'success' : state === 'Checking…' ? 'neutral' : 'warning'}
                >
                  {state}
                </StatusChip>
              </div>
            </div>
            <TextField
              label="Share name"
              value={name}
              maxLength={33}
              onChange={(e) => setName(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={!plan}
              aria-describedby={!plan ? 'name-rule' : undefined}
            />
            {!plan && (
              <p id="name-rule" role="alert" className="text-body-small text-error">
                Use a non-reserved name. Start with A–Z, then use letters, digits, - or _ (32 max).
              </p>
            )}
            {ready && plan && (
              <>
                <section aria-label="Connection examples" className="space-y-2">
                  <h3 className="text-title-medium">After setup</h3>
                  <div className="divide-y divide-outline-variant rounded-shape-panel bg-surface-container-low px-3">
                    {[
                      ['Finder', 'Go → Connect to Server', plan.finder],
                      ['Explorer', 'Address bar', plan.explorer],
                    ].map(([client, action, value]) => (
                      <div key={client} className="py-2">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                          <span className="text-label-large">{client}</span>
                          <span className="text-body-small text-on-surface-variant">{action}</span>
                        </div>
                        <code className="block text-body-small wrap-anywhere">{value}</code>
                      </div>
                    ))}
                  </div>
                </section>
                <details ref={disclosure}>
                  <summary className="min-h-11 cursor-pointer py-3 text-label-large text-primary">
                    Samba settings · preview
                  </summary>
                  <pre className="rounded-shape-medium bg-surface-container-low p-3 text-body-small wrap-anywhere whitespace-pre-wrap">
                    {plan.preview}
                  </pre>
                  <p className="mt-2 text-body-small">
                    Incomplete · No server path or users assigned.
                  </p>
                </details>
              </>
            )}
            {!ready && state !== 'Checking…' && (
              <p className="text-body-small">Recheck the folder before reviewing the plan.</p>
            )}
            <p className="text-body-small text-on-surface-variant">
              Not verified: server address, Samba service, name availability or account access.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap justify-end gap-2">
            <Dialog.Close asChild>
              <PillButton tone="quiet">Close</PillButton>
            </Dialog.Close>
            <PillButton
              ref={checkButton}
              tone="primary"
              aria-disabled={state === 'Checking…'}
              onClick={() => {
                if (state !== 'Checking…') recheck()
              }}
            >
              Recheck folder
            </PillButton>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export { validFolder } from './plan'

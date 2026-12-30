import { useQueryClient } from '@tanstack/react-query'
import { Dialog, DialogFrame } from '@usecloud/ui/overlays'
import { useEffect, useRef, useState } from 'react'

import { ApiError } from '@/shared/api'
import { PillButton, TonalSurface } from '@/shared/ui'

import { type Impact, outcomes, type Publisher, readImpact } from './impact'

type State = 'loading' | 'saving' | 'unknown' | 'changed' | 'unavailable' | Impact
const messages = {
  loading: 'Checking installed apps…',
  saving: 'Revoking the key and requesting stops…',
  unknown:
    'The result is unknown. The key may already be revoked. Check publisher trust and app status before taking further action.',
  changed: 'The review changed or expired. Close and review again.',
  unavailable: 'Could not confirm the current publisher and apps. No request to revoke was sent.',
}
export function Revocation({
  publisher,
  disabled,
  stale = false,
  onDenied,
}: {
  publisher: Publisher
  disabled: boolean
  stale?: boolean
  onDenied?: () => void
}) {
  const client = useQueryClient()
  const [state, setState] = useState<State>()
  const pending = useRef<AbortController | null>(null)
  const close = useRef<HTMLButtonElement>(null)
  const label = useRef<HTMLParagraphElement>(null)
  useEffect(() => () => pending.current?.abort(), [])
  function refresh() {
    void client.invalidateQueries({ queryKey: ['publishers'] })
    void client.invalidateQueries({ queryKey: ['platform'] })
  }
  async function run(prior?: Impact) {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    const timer = setTimeout(() => controller.abort(), prior ? 60000 : 15000)
    setState(prior ? 'saving' : 'loading')
    if (prior) close.current?.focus()
    try {
      const result = await readImpact(publisher, controller.signal, prior)
      if (pending.current === controller) setState(result)
    } catch (error) {
      if (
        pending.current === controller &&
        error instanceof ApiError &&
        [401, 403].includes(error.status)
      )
        onDenied?.()
      if (pending.current === controller)
        setState(
          error instanceof ApiError && error.status === 409
            ? 'changed'
            : prior
              ? 'unknown'
              : 'unavailable',
        )
    } finally {
      clearTimeout(timer)
      if (pending.current === controller) pending.current = null
      if (prior) refresh()
    }
  }
  const impact = typeof state === 'object' ? state : undefined
  return (
    <>
      <p ref={label} tabIndex={-1}>
        {publisher.name} ·{' '}
        {stale
          ? 'Status unavailable'
          : publisher.revoked
            ? 'Revoked'
            : publisher.trusted
              ? 'Trusted'
              : 'Untrusted'}
      </p>
      <p className="text-mono-small break-all">{publisher.keyId}</p>
      <Dialog.Root
        open={state !== undefined}
        onOpenChange={(open) => {
          if (open) {
            void run()
            return
          }
          if (state === 'saving') return
          pending.current?.abort()
          pending.current = null
          setState(undefined)
          if (state === 'changed') refresh()
        }}
      >
        {!publisher.revoked && (
          <Dialog.Trigger asChild>
            <PillButton tone="quiet" disabled={disabled}>
              Review revocation
            </PillButton>
          </Dialog.Trigger>
        )}
        <DialogFrame
          title={impact?.saved ? 'Key revocation saved' : 'Review revocation'}
          className="max-h-[calc(100dvh-2rem)] overflow-auto text-body-medium max-sm:!gap-2 max-sm:[--dialog-inset:0.5rem] max-[20rem]:-mx-3"
          onCloseAutoFocus={(event) => {
            if (publisher.revoked || disabled) {
              event.preventDefault()
              label.current?.focus()
            }
          }}
          actions={
            <>
              {impact && !impact.saved && !publisher.revoked && (
                <PillButton
                  className="max-sm:max-w-full max-sm:min-w-0 max-sm:!px-1 max-sm:whitespace-normal"
                  tone="danger"
                  disabled={disabled}
                  onClick={() => void run(impact)}
                >
                  Revoke key
                </PillButton>
              )}
            </>
          }
        >
          <Dialog.Close asChild>
            <PillButton ref={close} tone="quiet" aria-disabled={state === 'saving'}>
              {impact && !impact.saved ? 'Cancel' : 'Close'}
            </PillButton>
          </Dialog.Close>
          {typeof state === 'string' && <p role="status">{messages[state]}</p>}
          {impact && (
            <>
              <TonalSurface className="space-y-1 max-sm:!p-1">
                <p className="text-title-medium">{impact.name}</p>
                <p>{impact.publisherId}</p>
                <p className="text-body-small">SHA-256 fingerprint</p>
                <p className="text-mono-small break-all">{impact.keyId}</p>
              </TonalSurface>
              <p role="status">
                {impact.saved
                  ? 'Revocation saved. Check current app status separately. Reload open apps to clear running code.'
                  : 'Revocation is permanent. New starts are blocked and each listed app receives a stop request. A stop may fail.'}
              </p>
              <details open>
                <summary className="cursor-pointer py-2 text-title-medium">
                  Affected apps ({impact.apps.length})
                </summary>
                {impact.apps.length > 0 && (
                  <ul aria-label="Affected apps" className="space-y-2">
                    {impact.apps.map((app) => (
                      <li key={app.id} className="rounded-shape-panel bg-surface p-1 sm:p-3">
                        <p className="font-semibold">
                          {app.id} · {app.version}
                        </p>
                        <p className="text-body-small">
                          Recorded at review · {app.status || 'unknown'}
                        </p>
                        {app.stop && (
                          <p
                            className={app.stop === 'succeeded' ? 'text-on-surface' : 'text-error'}
                          >
                            {outcomes[app.stop]}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </details>
            </>
          )}
        </DialogFrame>
      </Dialog.Root>
    </>
  )
}

import { useQueryClient } from '@tanstack/react-query'
import { Dialog } from '@usecloud/ui/overlays'
import { useLayoutEffect, useRef, useState } from 'react'

import { applicationKeys, type useApplicationRegistry } from '@/entities/application'
import { request } from '@/shared/api'
import { PillButton, StatusChip } from '@/shared/ui'

import { checkInstall, clearReference, readReference } from './install-attempt'

export function InstallReceipt({
  storageKey,
  unavailable,
  id,
  onConfirmed,
}: {
  storageKey: string
  unavailable: boolean
  id: string
  onConfirmed: () => void
}) {
  const client = useQueryClient()
  type Registry = NonNullable<ReturnType<typeof useApplicationRegistry>['data']>
  const [ref] = useState(() => readReference(storageKey))
  const checkButton = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    // Entering this receipt replaces the review, including its focused control.
    checkButton.current?.focus()
  }, [])
  const active = useRef<AbortController | null>(null)
  const [showUnavailable, setShowUnavailable] = useState(unavailable)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [registration, setRegistration] = useState<string>()
  const [message, setMessage] = useState('Installation outcome unconfirmed. Do not resubmit.')
  useLayoutEffect(() => () => active.current?.abort(), [])
  async function check() {
    if (!ref || active.current) return
    const controller = new AbortController()
    active.current = controller
    setShowUnavailable(false)
    setFailed(false)
    setRegistration(undefined)
    setBusy(true)
    const session = () => client.getQueryData<{ id: string; role: string }>(['session'])
    const actor = session()?.id
    const current = () =>
      !!actor &&
      session()?.id === actor &&
      session()?.role === 'admin' &&
      !controller.signal.aborted
    const deadline = window.setTimeout(() => {
      if (active.current !== controller || controller.signal.aborted) return
      controller.abort()
      active.current = null
      setMessage('Installation check timed out. Check again without resubmitting.')
      setBusy(false)
    }, 15000)
    controller.signal.addEventListener('abort', () => window.clearTimeout(deadline), { once: true })
    try {
      if (!current()) return
      const before = client.getQueryState(applicationKeys.all)?.dataUpdateCount
      let fresh: Registry | undefined
      const result = await checkInstall(id, ref, controller.signal, async () => {
        if (!current()) throw new Error()
        // A private read shares the receipt deadline, not the shell's polling or retries.
        fresh = await request<Registry>('/api/v1/apps', {
          signal: controller.signal,
          cache: 'no-store',
        })
        if (!Array.isArray(fresh.systemApplications)) throw new Error()
        return fresh.applications
      })
      if (!current()) return
      setFailed(result.failed === true)
      setRegistration(result.registration)
      setMessage(result.message)
      if (result.confirmed) {
        if (fresh && client.getQueryState(applicationKeys.all)?.dataUpdateCount === before)
          client.setQueryData(applicationKeys.all, fresh)
        clearReference(storageKey, ref)
        onConfirmed()
      }
    } catch {
      if (current())
        setMessage('Registration record unavailable. Check again without resubmitting.')
    } finally {
      window.clearTimeout(deadline)
      if (active.current === controller) {
        active.current = null
        setBusy(false)
      }
    }
  }
  return (
    <>
      <div
        role="region"
        aria-label="Registration details"
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Named scroll region requires keyboard access even when all actions are disabled.
        tabIndex={0}
        className="min-h-0 space-y-2 overflow-auto overscroll-contain rounded-shape-row p-1"
      >
        <Dialog.Description className="text-body-medium">
          {ref
            ? 'Read-only check · No installation or retry'
            : 'Installation reference unavailable. Check Installed applications with an administrator.'}
        </Dialog.Description>
        {showUnavailable && (
          <p
            role="alert"
            className="rounded-shape-row bg-error-container p-3 text-on-error-container"
          >
            Service is temporarily unavailable. The installation may still have been registered.
          </p>
        )}
        <div role="status" className="grid gap-1 text-body-medium">
          {ref && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-shape-panel bg-surface-container-high p-3">
              <span className="text-label-large">
                Version <bdi className="font-mono">{ref.version}</bdi>
              </span>
              <StatusChip tone={registration === 'Registered' ? 'info' : 'warning'}>
                {registration ?? 'Registration unknown'}
              </StatusChip>
            </div>
          )}
          <div className="grid gap-1 rounded-shape-panel bg-surface-container-high p-3">
            <span className="text-label-medium text-on-surface-variant">
              Installed applications · Last check
            </span>
            {busy ? (
              'Checking installation…'
            ) : failed ? (
              <>
                <StatusChip tone="error">Startup or trust checks failed</StatusChip>
                <strong>Package matched</strong>
                <span>Check Settings → Installed applications</span>
              </>
            ) : (
              message
            )}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-1">
        {ref && (
          <PillButton
            tone="primary"
            ref={checkButton}
            aria-disabled={busy}
            onClick={() => void check()}
          >
            Check installation
          </PillButton>
        )}
        <Dialog.Close asChild>
          <PillButton tone="quiet">Close</PillButton>
        </Dialog.Close>
      </div>
    </>
  )
}

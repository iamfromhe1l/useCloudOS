import { Dialog } from '@usecloud/ui/overlays'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { useApplicationRegistry } from '@/entities/application'
import { PillButton } from '@/shared/ui'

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
  const registry = useApplicationRegistry({ observeOnly: true })
  const [ref] = useState(() => readReference(storageKey))
  const checkButton = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (document.activeElement === document.body) checkButton.current?.focus()
  }, [])
  const active = useRef<AbortController | null>(null)
  const [showUnavailable, setShowUnavailable] = useState(unavailable)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(
    'Installation outcome unconfirmed. Checking only reads the registration record and installed applications.',
  )
  useEffect(() => () => active.current?.abort(), [])
  async function check() {
    if (!ref || active.current) return
    const controller = new AbortController()
    active.current = controller
    setShowUnavailable(false)
    setBusy(true)
    try {
      const result = await checkInstall(
        id,
        ref,
        AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        async () => {
          const read = await registry.refetch({ throwOnError: true })
          if (!read.data || !read.isSuccess || read.fetchStatus !== 'idle') throw new Error()
          return read.data.applications
        },
      )
      if (controller.signal.aborted) return
      setMessage(result.message)
      if (result.confirmed) {
        clearReference(storageKey, ref)
        onConfirmed()
      }
    } catch {
      if (!controller.signal.aborted)
        setMessage('Registration record unavailable. Check again without resubmitting.')
    } finally {
      active.current = null
      setBusy(false)
    }
  }
  return (
    <>
      <Dialog.Description className="text-body-medium">
        {ref
          ? 'Reviewed version ' + ref.version + '. No package will be installed by this check.'
          : 'Installation reference unavailable. Check Installed applications with an administrator.'}
      </Dialog.Description>
      {showUnavailable && (
        <p role="alert">
          Service is temporarily unavailable. The installation may still have been registered.
        </p>
      )}
      <p role="status" className="text-body-medium">
        {busy ? 'Checking installation…' : message}
      </p>
      <div className="flex flex-wrap gap-2">
        {ref && (
          <PillButton ref={checkButton} aria-disabled={busy} onClick={() => void check()}>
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

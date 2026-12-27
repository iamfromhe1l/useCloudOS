import { useQueryClient } from '@tanstack/react-query'
import { type PropsWithChildren, useEffect, useLayoutEffect, useRef, useState } from 'react'

import { Icon } from '@/shared/ui'

export function ConnectionGate({
  children,
  check,
}: PropsWithChildren<{ check: () => Promise<boolean> }>) {
  const client = useQueryClient()
  const [state, setState] = useState<'offline' | 'checking' | 'ready'>(() =>
    navigator.onLine ? 'ready' : 'offline',
  )
  const dialog = useRef<HTMLDialogElement>(null)
  const verify = useRef(check)
  useLayoutEffect(() => {
    verify.current = check
  }, [check])
  useEffect(() => {
    let attempt = 0
    function offline() {
      attempt++
      setState('offline')
    }
    async function reconnect() {
      const current = ++attempt
      setState('checking')
      const ok = await verify.current()
      if (current !== attempt) return
      if (ok) {
        await client.invalidateQueries({
          predicate: (query) =>
            ['system', 'storage', 'platform', 'notifications'].includes(String(query.queryKey[0])),
        })
      }
      if (current === attempt) setState('ready')
    }
    window.addEventListener('offline', offline)
    window.addEventListener('online', reconnect)
    if (!navigator.onLine) offline()
    return () => {
      attempt++
      window.removeEventListener('offline', offline)
      window.removeEventListener('online', reconnect)
    }
  }, [client])
  useLayoutEffect(() => {
    const element = dialog.current
    if (!element) return
    if (state === 'ready') {
      if (element.open) element.close()
    } else if (!element.open) element.showModal()
  }, [state])
  return (
    <>
      {children}
      <dialog
        ref={dialog}
        aria-labelledby="connection-title"
        onCancel={(event) => event.preventDefault()}
        className="fixed inset-0 m-auto w-[min(24rem,90vw)] rounded-shape-panel bg-surface-container p-6 text-on-surface backdrop:bg-surface"
      >
        <Icon name="cloud" className="size-8" />
        <p id="connection-title" role="status" className="my-3 text-title-large">
          {state === 'offline' ? 'You’re offline' : 'Checking your connection…'}
        </p>
        <p className="mb-4 text-body-medium">
          {state === 'offline'
            ? 'Reconnect to your network. This screen will close after we check your connection.'
            : 'Waiting for your cloud to respond.'}
        </p>
      </dialog>
    </>
  )
}

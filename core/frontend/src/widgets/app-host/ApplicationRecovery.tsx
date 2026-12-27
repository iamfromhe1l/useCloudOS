import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

import { useApplicationRegistry } from '@/entities/application'
import { ErrorState, PillButton } from '@/shared/ui'

type Session = { id: string; role: string }
export function ApplicationRecovery({
  kind,
  reopen,
}: {
  kind: 'registry' | 'absent' | 'conflict' | 'load' | 'render'
  reopen?: () => void
}) {
  const client = useQueryClient()
  const registry = useApplicationRegistry({ observeOnly: true })
  const navigate = useNavigate()
  const { appId } = useParams()
  const button = useRef<HTMLButtonElement>(null)
  const pending = useRef(false)
  const [state, setState] = useState<'idle' | 'checking' | 'failed' | 'missing' | 'changed'>('idle')
  async function retry() {
    if (pending.current) return
    pending.current = true
    setState('checking')
    try {
      const previous = client.getQueryState<Session>(['session'])
      // An inactive observer makes refetchQueries a no-op. Cached identity
      // alone must never count as a successful retry check.
      await client.refetchQueries(
        { queryKey: ['session'], exact: true, type: 'active' },
        { throwOnError: true, cancelRefetch: false },
      )
      const session = client.getQueryState<Session>(['session'])
      if (
        !previous?.data?.id ||
        !previous.data.role ||
        session?.status !== 'success' ||
        session.fetchStatus !== 'idle' ||
        session.dataUpdateCount <= previous.dataUpdateCount ||
        session.data?.id !== previous.data.id ||
        session.data.role !== previous.data.role
      )
        throw Error('Session changed')
      if (!button.current) return
      const before = registry.data?.applications.find((app) => app.manifest.metadata.id === appId)
      const result = await registry.refetch({ cancelRefetch: false })
      if (
        !result.isSuccess ||
        result.fetchStatus !== 'idle' ||
        client.getQueryState(['session'])?.status !== 'success' ||
        client.getQueryState(['session'])?.fetchStatus !== 'idle' ||
        client.getQueryData(['session']) !== session.data
      )
        throw Error('Registry unavailable')
      if (!button.current) return
      const matches = result.data.applications.filter((app) => app.manifest.metadata.id === appId)
      if (matches.length > 1) throw Error('Ambiguous app')
      if (button.current === document.activeElement && (reopen || matches.length === 1)) {
        button.current.closest<HTMLElement>('main')?.focus({ preventScroll: true })
      }
      if (reopen && (!before || before !== matches[0])) {
        // A registry replacement can unmount this recovery view. Never
        // dispatch a retry to the previous instance while React reconciles.
        setState('changed')
        return
      }
      if (reopen) reopen()
      else setState('missing')
    } catch {
      setState('failed')
    } finally {
      pending.current = false
    }
  }
  const message = {
    registry:
      'Installed apps could not be confirmed. Check again before deciding whether to install.',
    absent: 'No installed interface was found for this address. Check again or return Home.',
    load: 'Application failed to load. The desktop remains available.',
    render: 'Application failed to render. The desktop remains available.',
    conflict:
      'This interface conflicts with a previously loaded version. Save your work and reload the page before reopening it.',
  }[kind]
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <ErrorState title="Application unavailable" message={message} />
      {kind !== 'conflict' && (
        <p className="text-body-medium">
          Retry checks your session and installed apps. It does not install, restart or update a
          service.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {kind !== 'conflict' && (
          <PillButton
            ref={button}
            tone="primary"
            aria-disabled={state === 'checking' || undefined}
            onClick={() => void retry()}
          >
            Retry
          </PillButton>
        )}
        <PillButton onClick={() => navigate('/')}>Return Home</PillButton>
      </div>
      <p role="status" className="text-body-medium">
        {state === 'checking'
          ? 'Checking access and installation…'
          : state === 'failed'
            ? 'Could not confirm access or installation. Try again later.'
            : state === 'changed'
              ? 'Installed apps changed. Review the current window before retrying.'
              : state === 'missing'
                ? 'No installed interface found.'
                : ''}
      </p>
    </div>
  )
}

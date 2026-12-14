import { useQuery } from '@tanstack/react-query'
import { useLayoutEffect, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { ConnectedFamilySettings } from '@/features/family-settings'
import { PublisherTrust } from '@/features/publisher-trust'
import { SessionSecurity } from '@/features/session-security'
import { request } from '@/shared/api'
import { ErrorState, LoadingState, SettingsSection } from '@/shared/ui'

export function AccountSettings() {
  const [params] = useSearchParams()
  const family = params.get('view') === 'family'
  const session = useQuery({
    queryKey: ['session'],
    queryFn: () => request<{ id: string; role: string }>('/api/v1/session'),
    retry: false,
  })
  const actor =
    session.isSuccess &&
    session.fetchStatus === 'idle' &&
    session.data.role === 'admin' &&
    session.data.id
      ? session.data.id
      : undefined
  const entry = useRef<HTMLAnchorElement>(null)
  const back = useRef<HTMLAnchorElement>(null)
  const previous = useRef(family)
  useLayoutEffect(() => {
    if (family === previous.current) return
    previous.current = family
    if (family) back.current?.focus()
    else entry.current?.focus()
  }, [family])

  if (family)
    return (
      <div className="min-w-0 space-y-3">
        <Link
          ref={back}
          to="?section=users"
          className="inline-flex min-h-11 items-center text-label-large font-semibold text-primary underline"
        >
          Back to Account &amp; trust
        </Link>
        {actor ? (
          <ConnectedFamilySettings key={actor} actorId={actor} />
        ) : session.isPending || session.isFetching ? (
          <LoadingState message="Confirming account information…" />
        ) : (
          <ErrorState
            title="Family settings unavailable"
            message="An active administrator session must be confirmed to manage household membership."
          />
        )}
      </div>
    )
  return (
    <div className="min-w-0 space-y-6">
      <SessionSecurity />
      {actor && (
        <SettingsSection title="Family">
          <p className="text-body-small text-on-surface-variant">
            Choose existing household members. This does not share folders or change global account
            roles.
          </p>
          <Link
            ref={entry}
            to="?section=users&view=family"
            className="mt-2 inline-flex min-h-11 items-center text-label-large font-semibold text-primary underline"
          >
            Manage family
          </Link>
        </SettingsSection>
      )}
      <section
        aria-label="Application publisher trust"
        className="min-w-0 space-y-3 border-t border-outline-variant pt-4"
      >
        <p className="text-body-small text-on-surface-variant">
          Publisher trust concerns the code that applications may run. It is separate from your
          sign-in sessions and does not change who can sign in.
        </p>
        <PublisherTrust />
      </section>
    </div>
  )
}

import type { UseQueryResult } from '@tanstack/react-query'
import { useState } from 'react'

type Confirmation = Pick<
  UseQueryResult,
  'isSuccess' | 'fetchStatus' | 'isStale' | 'isFetchedAfterMount'
>

// A fresh successful cache on entry (for example from Home), or a read
// completed in this Store visit, is confirmed. Passive TTL expiry alone
// does not invalidate that confirmation. Active/paused reads and errors do.
export function useConfirmedRead(query: Confirmation) {
  const [confirmedAtEntry] = useState(
    () => query.isSuccess && query.fetchStatus === 'idle' && !query.isStale,
  )
  return (
    query.isSuccess &&
    query.fetchStatus === 'idle' &&
    (confirmedAtEntry || query.isFetchedAfterMount)
  )
}

export function FirstAppGuide() {
  return (
    <section
      aria-labelledby="first-app-heading"
      className="rounded-shape-panel border border-outline-variant bg-surface-container-low p-4"
    >
      <h3 id="first-app-heading" className="text-title-medium font-semibold">
        Choose your first app
      </h3>
      <p className="mt-1 text-body-small text-on-surface-variant">
        Apps add features when you need them. View an application to review its purpose and
        requested access. Browsing does not install apps.
      </p>
    </section>
  )
}

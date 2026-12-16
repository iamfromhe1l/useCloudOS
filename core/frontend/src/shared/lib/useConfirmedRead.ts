import type { UseQueryResult } from '@tanstack/react-query'
import { useState } from 'react'

type Confirmation = Pick<
  UseQueryResult,
  'isSuccess' | 'fetchStatus' | 'isStale' | 'isFetchedAfterMount'
>

// A fresh successful cache on entry (for example from a previous screen), or a read
// completed in this visit, is confirmed. Passive TTL expiry alone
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

import { type Query, type QueryCache, useQueryClient } from '@tanstack/react-query'
import { useCallback, useSyncExternalStore } from 'react'

import { ApiError } from '@/shared/api'

export const applicationKeys = { all: ['platform', 'applications'] } as const

// One listener per cache. The query object is discarded by ConnectionGate on
// account changes. Retain only a block reason, never the response or an identity.
const watching = new WeakSet<QueryCache>()
type Block = 'denied' | 'unknown'
const blocked = new WeakMap<Query, Block>()
function blockReason(error: unknown): Block | undefined {
  // The current client can throw TypeError for a null HTTP error envelope.
  if (error instanceof ApiError && [401, 403].includes(error.status)) return 'denied'
  if (error instanceof TypeError) return 'unknown'
}
export function watchRegistryAccess(cache: QueryCache) {
  if (watching.has(cache)) return
  watching.add(cache)
  cache.subscribe((event) => {
    if (event.type !== 'updated') return
    const { query, action } = event
    if (
      query.queryKey.length !== 2 ||
      query.queryKey[0] !== applicationKeys.all[0] ||
      query.queryKey[1] !== applicationKeys.all[1]
    )
      return
    if (action.type === 'success' && !action.manual) {
      if (Array.isArray((query.state.data as { applications?: unknown } | undefined)?.applications))
        blocked.delete(query)
    } else {
      const reason = blockReason(query.state.error) ?? blockReason(query.state.fetchFailureReason)
      if (reason && blocked.get(query) !== 'denied') blocked.set(query, reason)
    }
  })
}
export function useRegistryBlock() {
  const cache = useQueryClient().getQueryCache()
  const subscribe = useCallback((notify: () => void) => cache.subscribe(notify), [cache])
  return useSyncExternalStore(subscribe, () => {
    const entry = cache.find({ queryKey: applicationKeys.all })
    if (!entry) return undefined
    return (
      blocked.get(entry) ??
      blockReason(entry.state.error) ??
      blockReason(entry.state.fetchFailureReason)
    )
  })
}

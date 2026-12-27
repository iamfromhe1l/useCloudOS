import type { QueryClient } from '@tanstack/react-query'
import { useLayoutEffect } from 'react'

// The app outlives individual routes. A read started before a permission change
// must never qualify, even if its result arrives after access returns.
const scopes = new WeakMap<QueryClient, WeakSet<object>>()

export function usePortReadScope(client: QueryClient, allowed: boolean) {
  useLayoutEffect(() => {
    if (!allowed) {
      scopes.set(client, new WeakSet())
      return
    }
    const observed = scopes.get(client)
    if (!observed) return
    const started = new WeakSet<object>()
    return client.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.query.queryKey[0] !== 'containers') return
      if (event.action.type === 'fetch') {
        started.add(event.query)
        observed.delete(event.query)
      }
      if (event.action.type === 'success' && !event.action.manual && started.delete(event.query))
        observed.add(event.query)
    })
  }, [client, allowed])
}

export function inPortReadScope(client: QueryClient, key: readonly string[]) {
  const observed = scopes.get(client)
  if (!observed) return true
  const query = client.getQueryCache().find({ queryKey: key, exact: true })
  return !!query && observed.has(query)
}

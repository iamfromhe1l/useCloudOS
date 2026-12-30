import { useQuery } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import {
  type useApplicationRegistry,
  type useCatalog,
  useRegistryBlock,
} from '@/entities/application'
import { request } from '@/shared/api'

import { versionRows } from './version-check'

type Session = { id: string; role: string }
type Catalog = ReturnType<typeof useCatalog>
type Registry = ReturnType<typeof useApplicationRegistry>
type Reading = { catalog: Catalog['data']; registry: Registry['data']; expires: number }
export function useUpdateInbox(catalog: Catalog, registry: Registry) {
  const session = useQuery<Session>({
    queryKey: ['session'],
    queryFn: ({ signal }) => request<Session>('/api/v1/session', { signal, cache: 'no-store' }),
    enabled: false,
  })
  const owner =
    session.isSuccess &&
    session.fetchStatus === 'idle' &&
    session.data?.role === 'admin' &&
    typeof session.data.id === 'string' &&
    session.data.id.trim()
      ? session.data.id
      : undefined
  const blocked = useRegistryBlock()
  const [account, setAccount] = useState<string>()
  const [reading, setReading] = useState<Reading>()
  const [checking, setChecking] = useState(false)
  const [installedOnly, setInstalledOnly] = useState(false)
  function filter(value: boolean) {
    close()
    setInstalledOnly(value)
  }
  const [all, setAll] = useState(false)
  const pending = useRef<AbortController | null>(null)
  function close() {
    pending.current?.abort()
    setChecking(false)
    setReading(undefined)
    setAccount(undefined)
    setAll(false)
  }
  useLayoutEffect(() => {
    close()
    return () => pending.current?.abort()
  }, [owner])
  useEffect(() => {
    if (!reading) return
    const timeout = setTimeout(
      () => setReading(undefined),
      Math.max(0, reading.expires - Date.now()),
    )
    return () => clearTimeout(timeout)
  }, [reading])
  async function check() {
    if (!owner || checking) return
    setAccount(owner)
    setChecking(true)
    setReading(undefined)
    const task = new AbortController()
    pending.current = task
    const signal = AbortSignal.any([task.signal, AbortSignal.timeout(15000)])
    async function authorized() {
      const current = await request<Session>('/api/v1/session', { signal, cache: 'no-store' })
      return !signal.aborted && current?.id === owner && current?.role === 'admin'
    }
    try {
      if (!(await authorized())) return
      const [offers, apps] = await Promise.all([
        catalog.refetch({ cancelRefetch: false }),
        registry.refetch({ cancelRefetch: false }),
      ])
      if (!signal.aborted && offers.isSuccess && apps.isSuccess && (await authorized())) {
        setReading({
          catalog: offers.data,
          registry: apps.data,
          expires: Math.min(offers.dataUpdatedAt, apps.dataUpdatedAt) + 60000,
        })
      }
    } catch {
      // Never reuse an earlier reading after a failed session check.
    } finally {
      if (!task.signal.aborted) setChecking(false)
    }
  }
  const active = !!owner && owner === account
  const busy = checking || catalog.fetchStatus !== 'idle' || registry.fetchStatus !== 'idle'
  // Identical periodic cache refreshes cannot extend the explicit check's lifetime.
  const rows =
    active &&
    !busy &&
    !blocked &&
    reading &&
    Date.now() < reading.expires &&
    catalog.isSuccess &&
    registry.isSuccess &&
    catalog.data === reading.catalog &&
    registry.data === reading.registry
      ? versionRows(catalog.data, registry.data)
      : undefined
  return { installedOnly, filter, owner, active, check, close, rows, busy, all, setAll }
}

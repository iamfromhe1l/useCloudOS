import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import {
  applicationKeys,
  type useApplicationRegistry,
  type useCatalog,
  useRegistryBlock,
} from '@/entities/application'
import { request } from '@/shared/api'

import { versionRows } from './version-check'

const deadlineMs = 15_000
type Session = { id: string; role: string }
type Catalog = ReturnType<typeof useCatalog>
type Registry = ReturnType<typeof useApplicationRegistry>
type Reading = { catalog: Catalog['data']; registry: Registry['data']; expires: number }
export function useUpdateInbox(catalog: Catalog, registry: Registry) {
  const client = useQueryClient()
  const session = useQuery<Session>({
    queryKey: ['session'],
    queryFn: ({ signal }) => request<Session>('/api/v1/session', { signal, cache: 'no-store' }),
    enabled: false,
  })
  const owner =
    session.isSuccess &&
    !session.failureCount &&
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
    pending.current = null
    setChecking(false)
    setReading(undefined)
    setAccount(undefined)
    setAll(false)
  }
  useLayoutEffect(() => {
    close()
    return () => {
      pending.current?.abort()
      pending.current = null
    }
  }, [owner])
  useEffect(() => {
    if (!reading) return
    const timeout = setTimeout(
      () => setReading(undefined),
      Math.max(0, reading.expires - Date.now()),
    )
    return () => clearTimeout(timeout)
  }, [reading])
  // A history mount may revalidate the same subject. Suspend the rows, not
  // the return route, until the shared session has settled.
  const refreshing =
    session.fetchStatus !== 'idle' ||
    catalog.fetchStatus !== 'idle' ||
    registry.fetchStatus !== 'idle'
  const invalid =
    blocked ||
    !catalog.isSuccess ||
    !registry.isSuccess ||
    catalog.data !== reading?.catalog ||
    registry.data !== reading?.registry
  useLayoutEffect(() => {
    if (!reading) return
    if (invalid) return setReading(undefined)
    if (!refreshing) return
    const timer = setTimeout(() => setReading(undefined), deadlineMs)
    return () => clearTimeout(timer)
  }, [invalid, reading, refreshing])

  async function check(navigation?: { open?: () => void; back?: () => void }) {
    if (!owner || checking || pending.current) return
    setAccount(owner)
    setChecking(true)
    setReading(undefined)
    const task = new AbortController()
    pending.current = task
    const { signal } = task
    const deadline = Date.now() + deadlineMs
    const timer = setTimeout(() => task.abort(), deadlineMs)
    const stopped = new Promise<void>((resolve) =>
      signal.addEventListener('abort', () => resolve(), { once: true }),
    )
    async function authorized() {
      const current = await request<Session>('/api/v1/session', { signal, cache: 'no-store' })
      const cached = client.getQueryState<Session>(['session'])
      return (
        !signal.aborted &&
        pending.current === task &&
        Date.now() < deadline &&
        cached?.status === 'success' &&
        cached.fetchStatus === 'idle' &&
        cached.data?.id === owner &&
        cached.data?.role === 'admin' &&
        current?.id === owner &&
        current?.role === 'admin'
      )
    }
    async function run() {
      if (navigation?.back) {
        const shared = client.getQueryCache().find<Session>({ queryKey: ['session'] })
        if (shared?.state.fetchStatus === 'fetching') {
          const confirmed = await shared.promise
          if (signal.aborted || confirmed?.role !== 'admin' || confirmed.id !== owner) return
        }
      }
      if (!(await authorized())) return
      // Never join or cancel a pending read owned by another consumer or a prior attempt.
      const offersState = client.getQueryState(['platform', 'catalog'])
      const appsState = client.getQueryState(applicationKeys.all)
      if (offersState?.fetchStatus !== 'idle' || appsState?.fetchStatus !== 'idle') return
      if (navigation) {
        if (
          reading &&
          reading.expires > Date.now() &&
          offersState.status === 'success' &&
          offersState.data === reading.catalog &&
          appsState.status === 'success' &&
          appsState.data === reading.registry
        ) {
          setReading(reading)
          navigation.open?.()
        }
        return
      }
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
    }
    try {
      await Promise.race([run(), stopped])
    } catch {
      // Never reuse an earlier reading after a failed session check.
    } finally {
      clearTimeout(timer)
      if (pending.current === task) {
        pending.current = null
        setChecking(false)
        navigation?.back?.()
      }
    }
  }
  const active = !!owner && owner === account
  const busy = checking || (!!reading && refreshing)
  // Identical periodic cache refreshes cannot extend the explicit check's lifetime.
  const rows =
    active && !busy && !invalid && reading && Date.now() < reading.expires
      ? versionRows(catalog.data, registry.data)
      : undefined
  return { installedOnly, filter, owner, active, check, close, rows, busy, all, setAll }
}

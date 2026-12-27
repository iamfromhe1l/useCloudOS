import type { QueryClient } from '@tanstack/react-query'

import {
  type ContainerDetails,
  containerKeys,
  type ContainersResponse,
  inPortReadScope,
} from '@/entities/container'

export interface PortEvidence {
  matches: Map<string, Set<string>>
  checked: number
  missing: number
  stale: number
  unpublished: number
  expires: number
  inventory: 'current' | 'unknown' | 'stale'
}

const validPort = (n: number) => Number.isInteger(n) && n > 0 && n <= 65535

// Inspect the app's existing cache without mounting observers or initiating reads.
export function portEvidence(client: QueryClient, now: number): PortEvidence {
  const result: PortEvidence = {
    matches: new Map(),
    checked: 0,
    missing: 0,
    stale: 0,
    unpublished: 0,
    expires: Infinity,
    inventory: 'unknown',
  }
  const staleTime = client.getDefaultOptions().queries?.staleTime
  if (typeof staleTime !== 'number' || !Number.isFinite(staleTime) || staleTime <= 0) return result
  const ttl = staleTime
  function read<T>(key: readonly string[]) {
    const state = client.getQueryState<T>(key)
    if (!state?.data || !inPortReadScope(client, key)) return { status: 'unknown' } as const
    const expires = state.dataUpdatedAt + ttl
    if (
      state.fetchStatus !== 'idle' ||
      state.status !== 'success' ||
      state.isInvalidated ||
      state.dataUpdatedAt > now ||
      expires <= now
    )
      return { status: 'stale' } as const
    result.expires = Math.min(expires, result.expires)
    return { status: 'current', value: state.data } as const
  }
  const list = read<ContainersResponse>(containerKeys.all)
  if (list.status !== 'current') return { ...result, inventory: list.status }
  const items = list.value.containers
  if (
    !Array.isArray(items) ||
    items.some(
      (item) =>
        typeof item?.id !== 'string' ||
        !item.id ||
        typeof item.name !== 'string' ||
        typeof item.state !== 'string',
    ) ||
    new Set(items.map((item) => item.id)).size !== items.length
  )
    return result
  result.inventory = 'current'
  for (const item of items) {
    const detail = read<ContainerDetails>(containerKeys.detail(item.id))
    if (detail.status === 'stale') {
      result.stale++
      continue
    }
    const data = detail.value
    if (
      !data ||
      data.id !== item.id ||
      data.name !== item.name ||
      data.state !== item.state ||
      !Array.isArray(data.ports) ||
      data.ports.some(
        (port) =>
          !port ||
          !validPort(port.container_port) ||
          (port.host_port !== 0 && !validPort(port.host_port)) ||
          !['tcp', 'udp', 'sctp'].includes(port.protocol),
      )
    ) {
      result.missing++
      continue
    }
    result.checked++
    for (const port of data.ports) {
      if (port.host_port === 0) {
        result.unpublished++
        continue
      }
      const key = port.host_port + '/' + port.protocol
      const names = result.matches.get(key) ?? new Set<string>()
      names.add(item.name || item.id.slice(0, 12))
      result.matches.set(key, names)
    }
  }
  return result
}

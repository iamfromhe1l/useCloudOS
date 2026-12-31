import type { ContainerDetails, ContainerPort, ContainerSummary } from '@/entities/container'
import { ApiError, request } from '@/shared/api'

export const selectionLimit = 8
type Binding = ContainerPort & { item: ContainerSummary }
const valid = (n: number) => Number.isInteger(n) && n > 0 && n <= 65535

function bindings(item: ContainerSummary, detail: ContainerDetails) {
  if (
    !detail ||
    detail.id !== item.id ||
    detail.name !== item.name ||
    detail.state !== item.state ||
    detail.state !== 'running' ||
    !Array.isArray(detail.ports) ||
    detail.ports.length > 128
  )
    return
  const unique = new Map<string, Binding>()
  for (const port of detail.ports) {
    if (
      !port ||
      !valid(port.container_port) ||
      (port.host_port !== 0 && !valid(port.host_port)) ||
      !['tcp', 'udp', 'sctp'].includes(port.protocol)
    )
      return
    // Docker may return multiple addresses for the same mapping. The API omits them.
    if (port.host_port)
      unique.set([port.host_port, port.protocol, port.container_port].join('/'), { ...port, item })
  }
  return [...unique.values()]
}

export async function readPorts(items: ContainerSummary[], signal: AbortSignal) {
  if (
    !items.length ||
    items.length > selectionLimit ||
    new Set(items.map((i) => i.id)).size !== items.length ||
    items.some((i) => !/^[-a-zA-Z0-9_]{1,128}$/.test(i.id))
  )
    throw Error('Invalid selection')
  const rows: Binding[] = []
  const missing: ContainerSummary[] = []
  for (const item of items) {
    signal.throwIfAborted()
    let found
    try {
      const detail = await request<ContainerDetails>('/containers/' + encodeURIComponent(item.id), {
        signal,
        cache: 'no-store',
        redirect: 'error',
      })
      found = bindings(item, detail)
    } catch (error) {
      if (error instanceof ApiError && [401, 403].includes(error.status)) throw error
    }
    signal.throwIfAborted()
    if (found) rows.push(...found)
    else missing.push(item)
  }
  const counts = new Map<string, number>()
  const key = (b: Binding) => b.host_port + '/' + b.protocol
  for (const row of rows) counts.set(key(row), (counts.get(key(row)) ?? 0) + 1)
  return {
    missing,
    rows: rows
      .sort(
        (a, b) =>
          a.host_port - b.host_port ||
          a.protocol.localeCompare(b.protocol) ||
          a.container_port - b.container_port,
      )
      .map((row) => ({ ...row, repeated: (counts.get(key(row)) ?? 0) > 1 })),
  }
}

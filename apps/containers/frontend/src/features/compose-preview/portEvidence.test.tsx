import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, renderHook, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import { containerKeys, usePortReadScope } from '@/entities/container'

import { PortCheck, PortReadAccess } from './PortCheck'
import { portEvidence } from './portEvidence'

const one = { id: '1', name: 'gallery', state: 'running' }
const binding = { host_port: 8088, container_port: 80, protocol: 'tcp' }
const details = { ...one, ports: [binding, binding, { ...binding, host_port: 0 }] }
const key = containerKeys.detail(one.id)
function fixture() {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: 5000, gcTime: Infinity, retry: false } },
  })
  client.setQueryData(containerKeys.all, { containers: [one] })
  client.setQueryData(key, details)
  return client
}
it('checks only the published number and protocol, skips unpublished bindings and deduplicates names', () => {
  const client = fixture()
  const sample = portEvidence(client, Date.now())
  expect([...sample.matches]).toEqual([['8088/tcp', new Set(['gallery'])]])
  expect(sample.unpublished).toBe(1)
  expect(sample.checked).toBe(1)
})
it('keeps missing or inconsistent details unknown and ignores removed containers', () => {
  const client = fixture()
  client.setQueryData(containerKeys.all, { containers: [one, { ...one, id: '2' }] })
  expect(portEvidence(client, Date.now()).missing).toBe(1)
  client.setQueryData(key, { ...details, id: 'wrong' })
  expect(portEvidence(client, Date.now()).matches.size).toBe(0)
  client.setQueryData(containerKeys.all, { containers: [] })
  expect(portEvidence(client, Date.now()).checked).toBe(0)
  client.removeQueries()
  expect(portEvidence(client, Date.now()).inventory).toBe('unknown')
})
it('excludes invalidated, failed and pending reads even with data', async () => {
  const client = fixture()
  await client.invalidateQueries({ queryKey: key })
  expect(portEvidence(client, Date.now()).stale).toBe(1)
  let reject!: () => void
  const pending = client.fetchQuery({
    queryKey: key,
    queryFn: () =>
      new Promise((_, fail) => {
        reject = () => fail(new Error('denied'))
      }),
  })
  expect(portEvidence(client, Date.now()).matches.size).toBe(0)
  reject()
  await expect(pending).rejects.toThrow('denied')
  expect(portEvidence(client, Date.now()).matches.size).toBe(0)
  await client.invalidateQueries({ queryKey: containerKeys.all })
  expect(portEvidence(client, Date.now()).inventory).toBe('stale')
})
it('hides matching names on access loss and when the older detail expires', () => {
  vi.useFakeTimers()
  try {
    const client = fixture()
    vi.advanceTimersByTime(1000)
    client.setQueryData(containerKeys.all, { containers: [one] })
    const panel = (allowed: boolean) => (
      <QueryClientProvider client={client}>
        <PortReadAccess.Provider value={allowed}>
          <PortCheck
            plan={{
              issues: [],
              namedVolumes: [],
              services: [
                {
                  name: 'web',
                  image: null,
                  volumes: [],
                  ports: [{ published: 8088, target: 90, protocol: 'tcp' }],
                },
              ],
            }}
          />
        </PortReadAccess.Provider>
      </QueryClientProvider>
    )
    const view = render(panel(true))
    expect(screen.getByText(/Possible conflict with gallery/)).toBeVisible()
    view.rerender(panel(false))
    expect(screen.getByText(/without container read access/)).toBeVisible()
    expect(screen.queryByText(/gallery/)).toBeNull()
    view.rerender(panel(true))
    act(() => vi.advanceTimersByTime(4001))
    expect(screen.getByRole('status')).toHaveTextContent('Out of date: 1')
    expect(screen.queryByText(/gallery/)).toBeNull()
  } finally {
    vi.useRealTimers()
  }
})

it('requires new authorized inventory and detail reads after an immediate regrant', async () => {
  const client = fixture()
  const now = Date.now()
  const scope = renderHook((allowed: boolean) => usePortReadScope(client, allowed), {
    initialProps: true,
  })
  expect(portEvidence(client, now).checked).toBe(1)
  let release!: (value: typeof details) => void
  const pending = client.fetchQuery({
    queryKey: key,
    staleTime: 0,
    queryFn: () =>
      new Promise<typeof details>((resolve) => {
        release = resolve
      }),
  })
  scope.rerender(false)
  scope.rerender(true)
  expect(portEvidence(client, now).inventory).toBe('unknown')
  release(details)
  await pending
  expect(portEvidence(client, Date.now()).matches.size).toBe(0)
  await client.fetchQuery({
    queryKey: containerKeys.all,
    staleTime: 0,
    queryFn: async () => ({ containers: [one] }),
  })
  expect(portEvidence(client, Date.now()).missing).toBe(1)
  await client.fetchQuery({ queryKey: key, staleTime: 0, queryFn: async () => details })
  expect(portEvidence(client, Date.now()).checked).toBe(1)
  scope.unmount()
})

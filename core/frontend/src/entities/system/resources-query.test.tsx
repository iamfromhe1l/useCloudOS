import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { jsonResponse } from '@/shared/test/render'

import { useSystemResources } from './index'

afterEach(() => vi.unstubAllGlobals())

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  return renderHook(() => [useSystemResources(), useSystemResources()] as const, {
    reactStrictMode: true,
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  })
}

it('shares the first HTTP read across StrictMode replay and concurrent observers', async () => {
  const reading = {
    cpu: { logical_cores: 4, usage_percent: 12 },
    memory: { total_bytes: 100, used_bytes: 42, available_bytes: 58, usage_percent: 42 },
  }
  const fetch = vi.fn(() => jsonResponse(reading))
  vi.stubGlobal('fetch', fetch)
  const { result } = mount()
  await waitFor(() => expect(result.current.map((q) => q.data)).toEqual([reading, reading]))
  expect(fetch).toHaveBeenCalledExactlyOnceWith(
    '/api/v1/system/resources',
    expect.objectContaining({ cache: 'no-store', signal: expect.any(AbortSignal) }),
  )
})

it('does not send a request when all observers leave before dispatch', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  mount().unmount()
  await Promise.resolve()
  expect(fetch).not.toHaveBeenCalled()
})

it('aborts the shared in-flight request on final unmount', async () => {
  const fetch = vi.fn(
    (_url: string, { signal }: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(signal.reason), { once: true })
      }),
  )
  vi.stubGlobal('fetch', fetch)
  const { unmount } = mount()
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
  const signal = fetch.mock.calls[0]![1].signal
  expect(signal?.aborted).toBe(false)
  unmount()
  expect(signal?.aborted).toBe(true)
})

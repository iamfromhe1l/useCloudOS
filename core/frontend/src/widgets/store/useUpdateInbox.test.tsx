import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { useApplicationRegistry, useCatalog } from '@/entities/application'
import { jsonResponse } from '@/shared/test/render'

import { useUpdateInbox } from './useUpdateInbox'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
it('does not extend the session check when identical catalog data is refreshed', async () => {
  vi.useFakeTimers()
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  const admin = { id: 'one', role: 'admin' }
  const catalog = { source: 'local', applications: [] }
  client.setQueryData(['session'], admin)
  client.setQueryData(['platform', 'catalog'], catalog)
  client.setQueryData(['platform', 'applications'], { applications: [], systemApplications: [] })
  const fetch = vi.fn((url: string) =>
    jsonResponse(
      url.endsWith('/session')
        ? admin
        : url.endsWith('/catalog')
          ? catalog
          : { applications: [], systemApplications: [] },
    ),
  )
  vi.stubGlobal('fetch', fetch)
  const { result, unmount } = renderHook(
    () => useUpdateInbox(useCatalog(), useApplicationRegistry()),
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  )
  expect(fetch).not.toHaveBeenCalled()
  await act(async () => {
    await result.current.check()
    await vi.advanceTimersByTimeAsync(1)
  })
  expect(result.current.rows).toEqual([])
  await act(async () => {
    await vi.advanceTimersByTimeAsync(59000)
    client.setQueryData(['platform', 'catalog'], catalog)
    await vi.advanceTimersByTimeAsync(1000)
  })
  expect(result.current.rows).toBeUndefined()
  expect(fetch.mock.calls.filter(([url]) => url.endsWith('/session'))).toHaveLength(2)
  unmount()
  client.clear()
})

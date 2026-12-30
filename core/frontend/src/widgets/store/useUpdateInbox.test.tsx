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
function setup(delay?: string) {
  vi.useFakeTimers()
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  const admin = { id: 'one', role: 'admin' }
  const catalog = { source: 'local', applications: [] }
  client.setQueryData(['session'], admin)
  client.setQueryData(['platform', 'catalog'], catalog)
  client.setQueryData(['platform', 'applications'], { applications: [], systemApplications: [] })
  let release!: () => void
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  let calls = 0
  const fetch = vi.fn(async (url: string, _init?: RequestInit) => {
    if (++calls === Number(delay)) await held
    return jsonResponse(
      url.endsWith('/session')
        ? admin
        : url.endsWith('/catalog')
          ? catalog
          : { applications: [], systemApplications: [] },
    )
  })
  vi.stubGlobal('fetch', fetch)
  const { result, unmount } = renderHook(
    () => useUpdateInbox(useCatalog(), useApplicationRegistry()),
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  )
  return { result, unmount, fetch, release, client }
}
it('does not extend the session check when identical catalog data is refreshed', async () => {
  const { result, unmount, fetch, client } = setup()
  const catalog = client.getQueryData(['platform', 'catalog'])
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
it.each(['1', '2', '3', '4'])('bounds the entire check when request %s stalls', async (delay) => {
  const { result, release, unmount, fetch } = setup(delay)
  await act(async () => {
    void result.current.check()
    await vi.advanceTimersByTimeAsync(14999)
  })
  expect(result.current.busy).toBe(true)
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1)
  })
  expect(result.current.busy).toBe(false)
  expect(result.current.rows).toBeUndefined()
  await act(async () => {
    release()
    await vi.advanceTimersByTimeAsync(5)
  })
  expect(result.current.rows).toBeUndefined()
  expect(fetch.mock.calls.length).toBe(delay === '1' ? 1 : delay === '4' ? 4 : 3)
  await act(async () => {
    await result.current.check()
    await vi.advanceTimersByTimeAsync(1)
  })
  expect(result.current.rows).toEqual([])
  unmount()
})
it('discards a held registry result after identity changes', async () => {
  const { result, client, release, unmount } = setup('3')
  await act(async () => {
    void result.current.check()
    await vi.advanceTimersByTimeAsync(5)
  })
  await act(async () => {
    client.setQueryData(['session'], { role: 'admin', id: 'two' })
    await vi.advanceTimersByTimeAsync(2)
  })
  await act(async () => {
    release()
    await vi.advanceTimersByTimeAsync(5)
  })
  expect(result.current.active).toBe(false)
  expect(result.current.rows).toBeUndefined()
  unmount()
})

it('checks the same subject without caching on entry and return', async () => {
  const { result, fetch, unmount } = setup()
  await act(async () => {
    await result.current.check()
    await vi.advanceTimersByTimeAsync(1)
  })
  const open = vi.fn(),
    back = vi.fn()
  await act(async () => {
    await result.current.check({ open })
  })
  await act(async () => {
    await result.current.check({ back })
  })
  expect(open).toHaveBeenCalledTimes(1)
  expect(back).toHaveBeenCalledTimes(1)
  expect(
    fetch.mock.calls.filter(([url]) => url.endsWith('/session')).map(([, init]) => init?.cache),
  ).toEqual(Array(4).fill('no-store'))
  unmount()
})
it('does not join a previous stalled catalog read on retry', async () => {
  const { result, release, unmount, fetch } = setup('2')
  await act(async () => {
    void result.current.check()
    await vi.advanceTimersByTimeAsync(15000)
  })
  await act(async () => {
    await result.current.check()
  })
  expect(result.current.busy).toBe(false)
  expect(fetch.mock.calls.map(([url]) => url.split('/').pop())).toEqual([
    'session',
    'catalog',
    'apps',
    'session',
  ])
  await act(async () => {
    release()
    await vi.advanceTimersByTimeAsync(5)
  })
  expect(result.current.rows).toBeUndefined()
  unmount()
})

it('bounds Back during a shared session refresh without reviving expired rows', async () => {
  const { result, client, fetch, unmount } = setup()
  await act(async () => {
    await result.current.check()
    await vi.advanceTimersByTimeAsync(1)
  })
  expect(result.current.rows).toEqual([])
  let release!: () => void
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await act(async () => {
    void client.fetchQuery({
      queryKey: ['session'],
      staleTime: 0,
      queryFn: async () => {
        await held
        return { id: 'one', role: 'admin' }
      },
    })
    await vi.advanceTimersByTimeAsync(2)
  })
  expect(result.current.active).toBe(true)
  expect(result.current.rows).toBeUndefined()
  const back = vi.fn()
  await act(async () => {
    void result.current.check({ back })
    await vi.advanceTimersByTimeAsync(14999)
  })
  expect(back).not.toHaveBeenCalled()
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1)
  })
  expect(back).toHaveBeenCalledTimes(1)
  expect(result.current.busy).toBe(false)
  await act(async () => {
    release()
    await vi.advanceTimersByTimeAsync(5)
  })
  expect(result.current.rows).toBeUndefined()
  expect(fetch).toHaveBeenCalledTimes(4)
  unmount()
})

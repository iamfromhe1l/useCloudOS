import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { jsonResponse } from '@/shared/test/render'

import { notificationKeys, useNotifications } from './index'

const session = '/api/v1/session'
const list = '/api/v1/notifications'
const owner = { id: 'alpha', role: 'admin' }
const trip = [session, list, session]
afterEach(() => vi.unstubAllGlobals())
for (const phase of ['before', 'after']) {
  it.each([{ ...owner, role: 'user' }, { ...owner, id: 'bravo' }, { id: 'alpha' }, 401, 403, 503])(
    'forgets rows when ' + phase + ' session is %o',
    async (invalid) => {
      const client = new QueryClient()
      client.setQueryData(['session'], owner)
      const calls: string[] = []
      const fetch = vi.fn((url: string, init: RequestInit) => {
        calls.push(url)
        expect(init.cache).toBe('no-store')
        expect(init.redirect).toBe('error')
        expect(init.signal).toBeInstanceOf(AbortSignal)
        expect(init.method ?? 'GET').toBe('GET')
        expect(init.body).toBeUndefined()
        if (url === list)
          return jsonResponse({
            notifications: [
              { id: 1, message: 'Private', appId: 'files', createdAt: '2026-10-14T18:04:00Z' },
            ],
          })
        if (calls.length === (phase === 'before' ? 4 : 6))
          return typeof invalid === 'number' ? jsonResponse({}, invalid) : jsonResponse(invalid)
        return jsonResponse(owner)
      })
      vi.stubGlobal('fetch', fetch)
      const { result } = renderHook(() => useNotifications('["alpha","admin"]', false), {
        wrapper: ({ children }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      })
      await waitFor(() => expect(result.current.data?.rows?.[0]?.message).toBe('Private'))
      await act(async () => {
        await result.current.refetch()
      })
      await waitFor(() => expect(result.current.data).toEqual({ rows: null }))
      expect(
        client.getQueriesData({ queryKey: notificationKeys.all }).map(([, data]) => data),
      ).toEqual([{ rows: null }])
      expect(calls).toEqual([...trip, ...(phase === 'before' ? [session] : trip)])
    },
  )
}

it('does not issue a second trip on a StrictMode effect replay', async () => {
  const client = new QueryClient()
  client.setQueryData(['session'], owner)
  const reads: string[] = []
  vi.stubGlobal('fetch', (url: string) => {
    reads.push(url)
    return jsonResponse(url === list ? { notifications: [] } : owner)
  })
  const { result } = renderHook(
    () => useNotifications(JSON.stringify([owner.id, owner.role]), false),
    {
      reactStrictMode: true,
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  )
  await waitFor(() => expect(result.current.data?.rows).toEqual([]))
  expect(reads).toEqual(trip)
  await act(async () => {
    await result.current.refetch()
  })
  expect(reads).toEqual([...trip, ...trip])
})

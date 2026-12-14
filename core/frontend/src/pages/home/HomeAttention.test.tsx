import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { applicationKeys } from '@/entities/application'
import { jsonResponse } from '@/shared/test/render'

import { DashboardPage } from './DashboardPage'

const storageKey = ['storage', 'filesystems']
const registryKey = applicationKeys.all
const low = 'Data storage is running low'
const failed = 'One app needs attention'

const storageResponse = {
  filesystems: [{ mount_point: '/data', total_bytes: 100, available_bytes: 5, used_bytes: 95 }],
}
const registryResponse = {
  systemApplications: [],
  applications: [
    {
      status: 'failed',
      manifest: {
        metadata: { id: 'example', name: 'Synthetic app', version: '1' },
        navigation: { icon: 'apps', colorRole: 'primary', desktop: false, dock: false },
      },
    },
  ],
}

afterEach(() => {
  cleanup()
  onlineManager.setOnline(true)
  vi.unstubAllGlobals()
})

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } })
  client.setQueryData(['session'], { id: 'synthetic', role: 'admin' })
  let hold: ((response: Response) => void) | undefined
  let heldPath: string | undefined
  const fetch = vi.fn((input: RequestInfo | URL) => {
    const path = String(input)
    if (heldPath && path.endsWith(heldPath))
      return new Promise<Response>((resolve) => {
        hold = resolve
      })
    if (path.endsWith('/storage/filesystems')) return jsonResponse(storageResponse)
    if (path.endsWith('/apps')) return jsonResponse(registryResponse)
    if (path.endsWith('/system/info')) return jsonResponse({ hostname: 'synthetic' })
    throw new Error('Unexpected request: ' + path)
  })
  vi.stubGlobal('fetch', fetch)
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return {
    client,
    fetch,
    hold(path: string) {
      heldPath = path
    },
    release(response: Response) {
      heldPath = undefined
      expect(hold).toBeDefined()
      hold!(response)
      hold = undefined
    },
  }
}

describe('Home attention freshness', () => {
  it.each([
    { key: storageKey, path: '/storage/filesystems', hidden: low, other: failed },
    { key: registryKey, path: '/apps', hidden: failed, other: low },
  ])(
    'withholds only the refreshing metric through held refresh, failure and recovery: $path',
    async ({ key, path, hidden, other }) => {
      const fixture = setup()
      const { client } = fixture
      try {
        expect(await screen.findByText(low)).toBeVisible()
        expect(await screen.findByText(failed)).toBeVisible()
        // staleTime is zero: a passively stale but successfully completed read remains visible.
        expect(client.getQueryState(key)?.fetchStatus).toBe('idle')
        fixture.hold(path)
        let refresh!: Promise<void>
        act(() => {
          refresh = client.refetchQueries({ queryKey: key })
        })
        await waitFor(() => expect(client.getQueryState(key)?.fetchStatus).toBe('fetching'))
        await waitFor(() => expect(screen.queryByText(hidden)).not.toBeInTheDocument())
        expect(screen.getByText(other)).toBeVisible()
        await act(async () => {
          fixture.release(await jsonResponse({ error: { message: 'synthetic failure' } }, 503))
          await refresh
        })
        expect(client.getQueryState(key)?.status).toBe('error')
        expect(screen.queryByText(hidden)).not.toBeInTheDocument()
        expect(screen.getByText(other)).toBeVisible()
        await act(async () => {
          await client.refetchQueries({ queryKey: key })
        })
        expect(await screen.findByText(hidden)).toBeVisible()
        expect(screen.getByText(other)).toBeVisible()
      } finally {
        client.clear()
      }
    },
  )

  it('withholds both cached warnings while refresh is paused and restores them on reconnect', async () => {
    const { client, fetch } = setup()
    try {
      expect(await screen.findByText(low)).toBeVisible()
      expect(await screen.findByText(failed)).toBeVisible()
      const calls = fetch.mock.calls.length
      act(() => onlineManager.setOnline(false))
      act(() => {
        void client.refetchQueries({ queryKey: storageKey })
        void client.refetchQueries({ queryKey: registryKey })
      })
      await waitFor(() => expect(client.getQueryState(storageKey)?.fetchStatus).toBe('paused'))
      expect(client.getQueryState(registryKey)?.fetchStatus).toBe('paused')
      await waitFor(() =>
        expect(
          screen.queryByRole('region', { name: 'What needs attention' }),
        ).not.toBeInTheDocument(),
      )
      expect(fetch).toHaveBeenCalledTimes(calls)
      act(() => onlineManager.setOnline(true))
      expect(await screen.findByText(low)).toBeVisible()
      expect(await screen.findByText(failed)).toBeVisible()
    } finally {
      client.clear()
    }
  })
})

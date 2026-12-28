import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { Dialog } from '@usecloud/ui/overlays'
import { afterEach, expect, it, vi } from 'vitest'

import { applicationKeys } from '@/entities/application'
import { jsonResponse } from '@/shared/test/render'

import { readReference, reserveReference } from './install-attempt'
import { InstallReceipt } from './InstallReceipt'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  sessionStorage.clear()
})

it.each(['deadline', 'account', 'role'])(
  'discards registry results after a change of %s',
  async (reason) => {
    vi.useFakeTimers()
    const client = new QueryClient()
    const admin = { id: 'owner', role: 'admin' }
    client.setQueryData(['session'], admin)
    const ref = reserveReference('test', 'a'.repeat(64), '1.0.0')
    const confirmed = vi.fn()
    let finish!: (response: Response) => void
    // Ignore cancellation in the fixture so a genuinely late result reaches the handler.
    const registry = new Promise<Response>((resolve) => {
      finish = resolve
    })
    const fetch = vi.fn((path: string, _options: RequestInit) =>
      path === '/api/v1/apps' ? registry : jsonResponse({ result: 'registered' }),
    )
    vi.stubGlobal('fetch', fetch)
    render(
      <QueryClientProvider client={client}>
        <Dialog.Root>
          <InstallReceipt
            storageKey="test"
            id="sample"
            unavailable={false}
            onConfirmed={confirmed}
          />
        </Dialog.Root>
      </QueryClientProvider>,
    )
    const check = screen.getByRole('button', { name: 'Check installation' })
    await act(async () => {
      fireEvent.click(check)
    })
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(fetch.mock.calls[1][1].signal).toBe(fetch.mock.calls[0][1].signal)
    if (reason === 'deadline') {
      act(() => vi.advanceTimersByTime(15000))
      expect(fetch.mock.calls[1][1].signal?.aborted).toBe(true)
      expect(check).toBeEnabled()
      expect(screen.getByRole('status')).toHaveTextContent('timed out')
    } else
      client.setQueryData(
        ['session'],
        reason === 'role' ? { ...admin, role: 'user' } : { ...admin, id: 'other' },
      )
    await act(async () => {
      finish(await jsonResponse({ applications: [], systemApplications: [] }))
    })
    expect(client.getQueryData(applicationKeys.all)).toBeUndefined()
    expect(confirmed).not.toHaveBeenCalled()
    expect(readReference('test')).toEqual(ref)
    expect(screen.getByRole('status')).not.toHaveTextContent('registered')
  },
)

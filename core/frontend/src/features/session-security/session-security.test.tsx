import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { jsonResponse } from '@/shared/test/render'

import { SessionSecurity } from './index'

afterEach(() => vi.unstubAllGlobals())

it('invalidates pending consent after another read even with the same visible timestamps', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(['session'], { id: 'fixture', role: 'user' })
  const now = Date.now()
  const row = {
    createdAt: new Date(now - 20000),
    lastSeenAt: new Date(now - 10000),
    expiresAt: new Date(now + 60000),
  }
  const mock = vi.fn((input: RequestInfo | URL, options?: RequestInit) => {
    if (input !== '/api/v1/sessions' || options?.method) throw Error('Unexpected request')
    return jsonResponse({
      sessions: [
        { ...row, current: true },
        { ...row, current: false },
      ],
    })
  })
  vi.stubGlobal('fetch', mock)
  render(
    <QueryClientProvider client={client}>
      <SessionSecurity />
    </QueryClientProvider>,
  )
  await screen.findByText('Current session')
  await userEvent.click(screen.getByRole('button', { name: 'Sign out other sessions' }))
  expect(screen.getByRole('button', { name: 'Confirm sign out' })).toBeEnabled()
  await act(async () => {
    await client.invalidateQueries({ queryKey: ['sessions'] })
  })
  expect(await screen.findByText(/list changed/)).toBeVisible()
  expect(screen.getByRole('button', { name: 'Confirm sign out' })).toBeDisabled()
  expect(mock).toHaveBeenCalledTimes(2)
})

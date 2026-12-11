import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { ConnectedFamilySettings } from './ConnectedFamilySettings'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('waits for a confirmed refresh after explicit membership change', async () => {
  let member = false
  let failed = false
  const methods: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      methods.push(method)
      if (method === 'GET')
        return new Response(
          JSON.stringify({
            accounts: [{ id: 'core-account-example', name: 'Example member', member }],
          }),
          { status: 200 },
        )
      expect(input).toBe('/api/v1/family/members/core-account-example')
      if (failed)
        return new Response(JSON.stringify({ error: { message: 'Unavailable' } }), { status: 503 })
      member = method === 'PUT'
      return new Response(null, { status: 204 })
    }),
  )
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={client}>
      <ConnectedFamilySettings actorId="fixture-admin" />
    </QueryClientProvider>,
  )
  await user.click(await screen.findByRole('button', { name: 'Enroll Example member' }))
  expect(methods).toEqual(['GET'])
  await user.click(screen.getByRole('button', { name: 'Confirm enrollment' }))
  await screen.findByRole('button', { name: 'Exclude Example member' })
  expect(methods).toEqual(['GET', 'PUT', 'GET'])
  failed = true
  await user.click(screen.getByRole('button', { name: 'Exclude Example member' }))
  await user.click(screen.getByRole('button', { name: 'Confirm exclusion' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Membership change not confirmed')
  expect(await screen.findByRole('button', { name: 'Exclude Example member' })).toBeVisible()
  expect(methods).toEqual(['GET', 'PUT', 'GET', 'DELETE', 'GET'])
})

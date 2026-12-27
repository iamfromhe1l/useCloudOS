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

it.each(['missing', 'different', 'unavailable', 'lost response'])(
  'does not infer a successful enrollment after %s',
  async (scenario) => {
    const methods: string[] = []
    const sam = { id: 'sam', name: 'Sam', member: false }
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        methods.push(method)
        if (method === 'PUT') {
          if (scenario === 'lost response') throw new Error('offline')
          return new Response(null, { status: 204 })
        }
        if (methods.length === 3 && scenario === 'unavailable')
          return new Response(null, { status: 503 })
        const accounts =
          methods.length === 3 && scenario === 'missing'
            ? [{ ...sam, id: 'other', member: true }]
            : [
                {
                  ...sam,
                  member:
                    methods.length > 3 || (methods.length === 3 && scenario === 'lost response'),
                },
              ]
        return Response.json({ accounts })
      }),
    )
    const user = userEvent.setup()
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ConnectedFamilySettings actorId="admin" />
      </QueryClientProvider>,
    )
    await user.click(await screen.findByRole('button', { name: 'Enroll Sam' }))
    await user.click(screen.getByRole('button', { name: 'Confirm enrollment' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Membership change not confirmed')
    await user.click(
      screen.getByRole('button', { name: scenario === 'unavailable' ? 'Retry' : 'Refresh list' }),
    )
    await screen.findByRole('button', { name: 'Exclude Sam' })
    expect(screen.queryByText(/is now a family member/)).not.toBeInTheDocument()
    expect(methods).toEqual(['GET', 'PUT', 'GET', 'GET'])
  },
)

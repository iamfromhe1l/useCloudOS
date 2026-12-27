import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { jsonResponse } from '@/shared/test/render'

import { entry, installedEntry } from './store.test.fixtures'
import { UpdateComparison } from './UpdateComparison'
import { UpdateHistory } from './UpdateHistory'

afterEach(() => vi.unstubAllGlobals())

it('keeps missing or inconsistent grants unknown and hides unconfirmed versions', async () => {
  const previous = installedEntry('files', 'Files')
  previous.manifest.permissions = ['docker.read']
  const target = entry('files', 'Files')
  target.manifest.metadata.version = '1.1.0'
  const view = (grants: unknown, confirmed = true) => (
    <UpdateComparison
      candidate={target}
      installed={{ ...previous, trust: 'unsigned', grants: grants as string[] }}
      confirmed={confirmed}
    />
  )
  const { rerender } = render(view(undefined))
  await userEvent.click(screen.getByRole('button'))
  expect(screen.getByText('No longer requested')).toBeVisible()
  expect(screen.getByText('Grant unknown')).toBeVisible()
  rerender(view(['docker.manage']))
  expect(screen.getByText('No longer requested')).toBeVisible()
  expect(screen.getByText('Grant unknown')).toBeVisible()
  rerender(view([]))
  expect(screen.getByText('No longer requested')).toBeVisible()
  expect(screen.getByText('Not granted')).toBeVisible()
  rerender(view([], false))
  expect(screen.queryByText(/1.1.0/)).toBeNull()
  expect(screen.queryByText(/Not granted/)).toBeNull()
})

it('withholds history on session loss and isolates accounts even with a fresh cache', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  const session = (id: string, role: string) => client.setQueryData(['session'], { id, role })
  session('one', 'admin')
  let count = 0
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      if (String(input).endsWith('/session')) return jsonResponse({}, 403)
      if (!String(input).endsWith('/apps/files/update-history')) throw Error('Unexpected endpoint')
      count++
      return jsonResponse({
        entries: [
          { occurredAt: '2026-01-01T00:00:00Z', result: count === 1 ? 'rejected' : 'rolled_back' },
        ],
      })
    }),
  )
  render(
    <QueryClientProvider client={client}>
      <UpdateHistory id="files" installed />
    </QueryClientProvider>,
  )
  expect(await screen.findByText('Not applied')).toBeVisible()
  await act(async () => {
    await client.invalidateQueries({ queryKey: ['session'] })
  })
  await waitFor(() => expect(screen.queryByText('Not applied')).toBeNull())
  act(() => {
    session('two', 'user')
  })
  await waitFor(() => expect(screen.queryByText('Update history')).toBeNull())
  expect(count).toBe(1)
  act(() => {
    session('two', 'admin')
  })
  expect(await screen.findByText('Previous version restored')).toBeVisible()
  expect(screen.queryByText('Not applied')).toBeNull()
  expect(count).toBe(2)
})

it('treats malformed records as unavailable instead of reporting a partial success', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  client.setQueryData(['session'], { id: 'fixture', role: 'admin' })
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      jsonResponse({
        entries: [
          { occurredAt: '2026-01-01T00:00:00Z', result: 'success' },
          { occurredAt: 'invalid', result: 'rejected' },
        ],
      }),
    ),
  )
  render(
    <QueryClientProvider client={client}>
      <UpdateHistory id="backup" installed />
    </QueryClientProvider>,
  )
  expect(await screen.findByText('Update history is unavailable.')).toBeVisible()
  expect(screen.queryByText('Updated')).toBeNull()
})

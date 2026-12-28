import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'

import { applicationKeys } from '@/entities/application'
import { ApiError } from '@/shared/api'

import { MigrationSettings } from './MigrationSettings'

afterEach(() => vi.unstubAllGlobals())
const row = {
  manifest: {
    metadata: { id: 'journal', name: 'Journal', version: '3.2.1' },
    runtime: { type: 'native' },
    permissions: ['storage.app-data'],
  },
}
const data = { applications: [row], systemApplications: [] }
it.each([
  [403, {}],
  [401, {}],
  [403, null],
] as const)('keeps registry hidden after %i (%j), then 503 and remount', async (status, body) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  })
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(body, { status }))
    .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(Response.json(data))
  vi.stubGlobal('fetch', fetch)
  client.setQueryData(applicationKeys.all, data)
  const open = () =>
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <MigrationSettings />
        </MemoryRouter>
      </QueryClientProvider>,
    )
  const first = open()
  expect(screen.getByText('Journal')).toBeVisible()
  const read = () =>
    act(async () => {
      await client
        .getQueryCache()
        .find({ queryKey: applicationKeys.all })!
        .fetch()
        .catch(() => undefined)
    })
  const hidden = async () => {
    expect(await screen.findByText(/Inventory hidden/)).toBeVisible()
    expect(screen.queryByText(/Journal|journal|3\.2\.1|App data declared/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Download application inventory' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  }
  await read()
  await hidden()
  first.unmount()
  await read()
  const second = open()
  await hidden()
  expect(fetch).toHaveBeenCalledTimes(2)
  act(() => client.setQueryData(applicationKeys.all, data))
  await hidden()
  await read()
  expect(await screen.findByText('Journal')).toBeVisible()
  expect(
    screen.getByRole('button', { name: 'Download application inventory' }),
  ).not.toHaveAttribute('aria-disabled')
  expect(fetch).toHaveBeenCalledTimes(3)
  const current = client.getQueryCache().find({ queryKey: applicationKeys.all })!
  act(() => current.setState({ error: new ApiError('Synthetic', 401, 'DENIED'), status: 'error' }))
  await hidden()
  second.unmount()
  client.clear()
  open()
  expect(screen.queryByText(/Journal|Registry access denied/)).toBeNull()
  expect(screen.getByText(/Application inventory unavailable/)).toBeVisible()
})

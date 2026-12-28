import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'

import { applicationKeys } from '@/entities/application'
import { ApiError } from '@/shared/api'

import { MigrationSettings } from './MigrationSettings'

afterEach(() => vi.unstubAllGlobals())

function renderInventory() {
  const fetch = vi.fn(() => {
    throw new Error('Unexpected network request')
  })
  vi.stubGlobal('fetch', fetch)
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <MigrationSettings />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { client, fetch }
}

it('observes an existing registry without requesting it or mistaking unavailable for empty', async () => {
  const { client, fetch } = renderInventory()
  const download = screen.getByRole('button', { name: 'Download application inventory' })
  expect(screen.getByText(/Application inventory unavailable/)).toBeVisible()
  expect(download).toHaveAttribute('aria-disabled', 'true')
  expect(download).not.toHaveAttribute('disabled')
  act(() => client.setQueryData(applicationKeys.all, { applications: [], systemApplications: [] }))
  expect(await screen.findByText('No installed optional applications')).toBeVisible()
  expect(download).toHaveAttribute('aria-disabled', 'true')
  expect(download).not.toHaveAttribute('disabled')
  expect(fetch).not.toHaveBeenCalled()
})

it('keeps cached inventory visibly unconfirmed while updating, paused or failed, then recovers', async () => {
  const { client, fetch } = renderInventory()
  const download = screen.getByRole('button', { name: 'Download application inventory' })
  act(() =>
    client.setQueryData(applicationKeys.all, {
      applications: [{ manifest: { metadata: { id: 'files', name: 'Files', version: '0.4.0' } } }],
      systemApplications: [],
    }),
  )
  expect(await screen.findByText('Files', { exact: true })).toBeVisible()
  expect(download).not.toHaveAttribute('aria-disabled')
  const query = client.getQueryCache().find({ queryKey: applicationKeys.all })!
  for (const fetchStatus of ['fetching', 'paused'] as const) {
    act(() => query.setState({ fetchStatus }))
    expect(await screen.findByText('Last known inventory')).toBeVisible()
    expect(download).toHaveAttribute('aria-disabled', 'true')
    expect(download).not.toHaveAttribute('disabled')
    expect(screen.getByText('Files', { exact: true })).toBeVisible()
  }
  act(() =>
    query.setState({ fetchStatus: 'idle', status: 'error', error: new Error('Synthetic failure') }),
  )
  expect(await screen.findByText('Last known inventory')).toBeVisible()
  expect(download).toHaveAttribute('aria-disabled', 'true')
  expect(download).not.toHaveAttribute('disabled')
  act(() =>
    client.setQueryData(applicationKeys.all, {
      applications: [
        { manifest: { metadata: { id: 'backup', name: 'Backup', version: '0.15.0' } } },
      ],
      systemApplications: [],
    }),
  )
  expect(await screen.findByText('Backup', { exact: true })).toBeVisible()
  expect(screen.queryByText('Last known inventory')).not.toBeInTheDocument()
  expect(download).not.toHaveAttribute('aria-disabled')
  expect(fetch).not.toHaveBeenCalled()
})

it('reports partial export only while the registry read is confirmed', async () => {
  const { client, fetch } = renderInventory()
  act(() =>
    client.setQueryData(applicationKeys.all, {
      applications: Array.from({ length: 257 }, (_, index) => ({
        manifest: {
          metadata: { id: 'example-' + index, name: 'Example ' + index, version: '1.0.0' },
        },
      })),
      systemApplications: [],
    }),
  )
  expect(
    await screen.findByText(/Export limit: 256 applications. Omitted at the limit: 1./),
  ).toBeVisible()
  expect(
    within(screen.getByRole('list', { name: 'Installed applications for migration' })).getAllByRole(
      'listitem',
    ),
  ).toHaveLength(256)
  expect(
    screen.getByRole('button', { name: 'Download application inventory' }),
  ).not.toHaveAttribute('aria-disabled')
  const download = screen.getByRole('button', { name: 'Download application inventory' })
  const query = client.getQueryCache().find({ queryKey: applicationKeys.all })!
  act(() => query.setState({ fetchStatus: 'fetching' }))
  expect(await screen.findByText('Last known inventory')).toBeVisible()
  expect(screen.queryByText(/This export is partial/)).not.toBeInTheDocument()
  expect(download).toHaveAttribute('aria-disabled', 'true')

  act(() =>
    query.setState({ fetchStatus: 'idle', status: 'error', error: new Error('Synthetic failure') }),
  )
  expect(await screen.findByText(/Download is unavailable until it is confirmed/)).toBeVisible()
  expect(screen.queryByText(/Omitted at the limit/)).not.toBeInTheDocument()
  expect(download).toHaveAttribute('aria-disabled', 'true')
  expect(screen.getByText('Example 0', { exact: true })).toBeVisible()
  expect(fetch).not.toHaveBeenCalled()
})

it('clears evidence on pause and hides cached names on denial, even during retries', async () => {
  const { client, fetch } = renderInventory()
  const data = {
    applications: [
      {
        manifest: {
          metadata: { id: 'journal', name: 'Journal', version: '1.0.0' },
          runtime: { type: 'container' },
          permissions: ['storage.app-data'],
        },
        status: 'running',
        grants: [],
        publisherRevoked: true,
      },
    ],
    systemApplications: [],
  }
  act(() => client.setQueryData(applicationKeys.all, data))
  expect(await screen.findByText('App data declared')).toBeVisible()
  expect(screen.getByText('Publisher revoked')).toBeVisible()
  const query = client.getQueryCache().find({ queryKey: applicationKeys.all })!
  act(() => query.setState({ fetchStatus: 'paused' }))
  expect(await screen.findByText(/Storage details unavailable/)).toBeVisible()
  screen.getByRole('button', { name: 'All' }).focus()
  expect(screen.queryByText('Container')).toBeNull()
  act(() =>
    query.setState({
      fetchStatus: 'fetching',
      fetchFailureReason: new ApiError('secret', 403, 'DENIED'),
    }),
  )
  expect(await screen.findByText(/Registry access denied/)).toBeVisible()
  expect(screen.getByRole('button', { name: 'Download application inventory' })).toHaveFocus()
  expect(screen.queryByText('Journal')).toBeNull()
  expect(screen.queryByText('secret')).toBeNull()
  expect(screen.getByRole('button', { name: 'Download application inventory' })).toHaveAttribute(
    'aria-disabled',
    'true',
  )
  expect(fetch).not.toHaveBeenCalled()
})

it('never attributes duplicate IDs, malformed metadata or missing declarations to stored bytes', async () => {
  const { client } = renderInventory()
  const app = {
    manifest: {
      metadata: { id: 'one', name: 'One', version: '1.0.0' },
      runtime: { type: 'container' },
      permissions: ['storage.app-data'],
    },
  }
  act(() =>
    client.setQueryData(applicationKeys.all, {
      applications: [
        app,
        app,
        {
          manifest: {
            metadata: { id: 'two' },
            permissions: [null],
            runtime: { type: 'private-value' },
          },
        },
      ],
    }),
  )
  expect(await screen.findByText(/This export is partial/)).toBeVisible()
  expect(screen.getAllByText('Runtime unknown')).toHaveLength(2)
  expect(screen.getAllByText('Declaration unknown')).toHaveLength(2)
  expect(screen.queryByText('App data declared')).toBeNull()
  expect(screen.queryByText('private-value')).toBeNull()
})

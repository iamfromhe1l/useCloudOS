import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { applicationKeys } from '@/entities/application'
import { jsonResponse, renderPage } from '@/shared/test/render'

import { installedEntry, storeFetch } from './store.test.fixtures'
import { StoreApp } from './StoreApp'

afterEach(() => vi.unstubAllGlobals())

describe('Store first app', () => {
  it('guides a confirmed empty registry to app details without changing filters', async () => {
    vi.stubGlobal('fetch', storeFetch())
    renderPage(<StoreApp />)
    expect(await screen.findByRole('heading', { name: 'Choose your first app' })).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Installed' }))
    expect(screen.queryByRole('heading', { name: 'Choose your first app' })).not.toBeInTheDocument()
    expect(
      screen.getByText('No apps are installed yet. Choose All apps to browse the catalog.'),
    ).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'All apps' }))
    expect(screen.getByRole('heading', { name: 'Choose your first app' })).toBeVisible()
  })

  it('does not suggest apps when the catalog itself is empty', async () => {
    vi.stubGlobal('fetch', storeFetch({ catalog: [] }))
    renderPage(<StoreApp />)
    expect(
      await screen.findByText(
        'There are no packages available in the local catalog yet. Home and Settings remain available.',
      ),
    ).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Choose your first app' })).not.toBeInTheDocument()
  })

  it('does not infer first use from a failed registry read', async () => {
    const healthy = storeFetch()
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) =>
        String(input).endsWith('/api/v1/apps')
          ? jsonResponse({ error: { message: 'unavailable' } }, 503)
          : healthy(input),
      ),
    )
    renderPage(<StoreApp />)
    expect(await screen.findByText('2 apps')).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Choose your first app' })).not.toBeInTheDocument()
  })

  it('withdraws cached-empty guidance after a registry failure and restores it after Retry', async () => {
    let fail = false
    const healthy = storeFetch()
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) =>
        fail && String(input).endsWith('/api/v1/apps')
          ? jsonResponse({ error: { message: 'unavailable' } }, 503)
          : healthy(input),
      ),
    )
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    })
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <StoreApp />
        </MemoryRouter>
      </QueryClientProvider>,
    )
    const guide = () => screen.queryByRole('heading', { name: 'Choose your first app' })
    expect(await screen.findByRole('heading', { name: 'Choose your first app' })).toBeVisible()
    fail = true
    await act(async () => {
      await client.refetchQueries({ queryKey: applicationKeys.all })
    })
    expect(client.getQueryData(applicationKeys.all)).toEqual({
      applications: [],
      systemApplications: [],
    })
    await waitFor(() => expect(guide()).not.toBeInTheDocument())
    expect(screen.getByText('2 apps')).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Installed' }))
    expect(await screen.findByText('Could not refresh installed apps')).toBeVisible()
    expect(
      screen.queryByText('No apps are installed yet. Choose All apps to browse the catalog.'),
    ).not.toBeInTheDocument()
    fail = false
    await userEvent.click(screen.getByRole('button', { name: 'Retry installed apps' }))
    expect(
      await screen.findByText('No apps are installed yet. Choose All apps to browse the catalog.'),
    ).toBeVisible()
    expect(screen.queryByText('Could not refresh installed apps')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'All apps' }))
    expect(guide()).toBeVisible()
  })

  it('does not show first-app guidance for an installed registry', async () => {
    vi.stubGlobal('fetch', storeFetch({ installed: [installedEntry('files', 'Files')] }))
    renderPage(<StoreApp />)
    expect(await screen.findByText('2 apps')).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Choose your first app' })).not.toBeInTheDocument()
  })
})

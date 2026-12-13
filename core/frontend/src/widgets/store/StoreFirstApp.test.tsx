import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { applicationKeys } from '@/entities/application'
import { jsonResponse } from '@/shared/test/render'

import { entry, installedEntry, storeFetch } from './store.test.fixtures'
import { StoreApp } from './StoreApp'

const catalogKey = ['platform', 'catalog']
const emptyRegistry = { applications: [], systemApplications: [] }
const catalog = { applications: [entry('files', 'Files')], source: 'local' }
const guide = () => screen.queryByRole('heading', { name: 'Choose your first app' })

function renderStore(
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 5000, gcTime: Infinity } },
  }),
) {
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <StoreApp />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return client
}

afterEach(() => {
  onlineManager.setOnline(true)
  vi.unstubAllGlobals()
})

describe('first app guidance', () => {
  it('shows only for confirmed empty registry and unfiltered nonempty catalog', async () => {
    vi.stubGlobal('fetch', storeFetch())
    renderStore()
    expect(await screen.findByRole('heading', { name: 'Choose your first app' })).toBeVisible()
    const user = userEvent.setup()
    await user.type(screen.getByRole('textbox', { name: 'Search applications' }), 'Files')
    expect(guide()).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(guide()).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Installed' }))
    expect(guide()).not.toBeInTheDocument()
    expect(
      screen.getByText('No apps are installed yet. Choose All apps to browse the catalog.'),
    ).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'All apps' }))
    expect(guide()).toBeVisible()
  })

  it('omits guidance when a registry already has apps or catalog has no packages', async () => {
    const fetch = storeFetch({ installed: [installedEntry('files', 'Files')] })
    vi.stubGlobal('fetch', fetch)
    renderStore()
    await screen.findByText('2 apps')
    expect(guide()).not.toBeInTheDocument()
  })

  it('explains a confirmed empty catalog separately', async () => {
    vi.stubGlobal('fetch', storeFetch({ catalog: [] }))
    renderStore()
    expect(
      await screen.findByText(
        'There are no packages available in the local catalog yet. Home and Settings remain available.',
      ),
    ).toBeVisible()
    expect(guide()).not.toBeInTheDocument()
  })

  it('omits stale or paused cached results until both reads confirm', async () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 5000, gcTime: Infinity } },
    })
    const updatedAt = Date.now() - 60000
    client.setQueryData(applicationKeys.all, emptyRegistry, { updatedAt })
    client.setQueryData(catalogKey, catalog, { updatedAt })
    const fetch = vi.fn((input: RequestInfo | URL) =>
      jsonResponse(String(input).endsWith('/catalog') ? catalog : emptyRegistry),
    )
    vi.stubGlobal('fetch', fetch)
    onlineManager.setOnline(false)
    renderStore(client)
    expect(guide()).not.toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
    act(() => onlineManager.setOnline(true))
    expect(await screen.findByRole('heading', { name: 'Choose your first app' })).toBeVisible()
  })

  it('hides the cached-empty guide during a read, exposes error in All apps and restores it on retry', async () => {
    let held: Promise<Response> | undefined
    let release!: (response: Response) => void
    const fetch = vi.fn((input: RequestInfo | URL) =>
      String(input).endsWith('/catalog')
        ? jsonResponse(catalog)
        : (held ?? jsonResponse(emptyRegistry)),
    )
    vi.stubGlobal('fetch', fetch)
    const client = renderStore()
    expect(await screen.findByRole('heading', { name: 'Choose your first app' })).toBeVisible()
    held = new Promise<Response>((resolve) => {
      release = resolve
    })
    act(() => {
      void client.invalidateQueries({ queryKey: applicationKeys.all })
    })
    await waitFor(() => expect(guide()).not.toBeInTheDocument())
    release(await jsonResponse({ error: { message: 'unavailable' } }, 503))
    await screen.findByText('Could not refresh installed apps')
    expect(guide()).not.toBeInTheDocument()
    expect(screen.getByText('1 app')).toBeVisible()
    held = undefined
    await userEvent.click(screen.getByRole('button', { name: 'Retry installed apps' }))
    expect(await screen.findByRole('heading', { name: 'Choose your first app' })).toBeVisible()
    expect(screen.queryByText('Could not refresh installed apps')).not.toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Search applications' })).toHaveFocus(),
    )
  })
})

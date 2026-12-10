import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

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

  it('does not show first-app guidance for an installed registry', async () => {
    vi.stubGlobal('fetch', storeFetch({ installed: [installedEntry('files', 'Files')] }))
    renderPage(<StoreApp />)
    expect(await screen.findByText('2 apps')).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Choose your first app' })).not.toBeInTheDocument()
  })
})

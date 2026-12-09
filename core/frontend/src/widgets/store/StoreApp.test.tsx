import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MANIFEST_API_VERSION, type AppManifest, type PackageMetadata } from '@usecloud/manifest'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { jsonResponse, renderPage } from '@/shared/test/render'

import { StoreApp } from './StoreApp'

afterEach(() => vi.unstubAllGlobals())

const manifest = (id: string, name: string): AppManifest => ({
  apiVersion: MANIFEST_API_VERSION,
  kind: 'App',
  metadata: { id, name, description: `${name} for your cloud`, author: 'Acme', version: '1.0.0' },
  platform: { minVersion: '0.1.0', hostVersion: 1 },
  runtime: { type: 'native' },
  navigation: { icon: 'apps', colorRole: 'primary', dock: true, desktop: true },
  permissions: [],
})

const entry = (id: string, name: string): PackageMetadata => ({
  manifest: manifest(id, name),
  digest: `digest-${id}`,
  trust: 'unsigned',
})

const installedEntry = (id: string, name: string) => ({
  manifest: manifest(id, name),
  status: 'running',
  trust: 'unsigned',
  digest: `digest-${id}`,
  updateSnapshot: '',
  grants: [],
  installedAt: '2026-10-14T00:00:00Z',
  updatedAt: '2026-10-14T00:00:00Z',
})

function storeFetch(
  options: {
    catalog?: ReturnType<typeof entry>[]
    installed?: ReturnType<typeof installedEntry>[]
  } = {},
) {
  const { catalog = [entry('containers', 'Containers'), entry('files', 'Files')], installed = [] } =
    options
  return vi.fn((input: RequestInfo | URL) => {
    const path = String(input)
    if (path.endsWith('/api/v1/catalog'))
      return jsonResponse({ applications: catalog, source: 'local' })
    if (path.endsWith('/api/v1/apps'))
      return jsonResponse({ applications: installed, systemApplications: [] })
    throw new Error(`Unexpected request: ${path}`)
  })
}

function refreshFetch(options: {
  installed?: ReturnType<typeof installedEntry>[]
  mode: { current: 'ok' | 'fail' | 'hold' }
  hold?: { release?: (response: Response) => void }
}) {
  const { installed = [], mode, hold } = options
  return vi.fn((input: RequestInfo | URL) => {
    const path = String(input)
    if (path.endsWith('/api/v1/catalog')) {
      if (mode.current === 'hold') {
        return new Promise<Response>((resolve) => {
          if (hold) hold.release = resolve
        })
      }
      if (mode.current === 'fail') return jsonResponse({ error: { message: 'unavailable' } }, 503)
      return jsonResponse({
        applications: [entry('containers', 'Containers'), entry('files', 'Files')],
        source: 'local',
      })
    }
    if (path.endsWith('/api/v1/apps'))
      return jsonResponse({ applications: installed, systemApplications: [] })
    throw new Error(`Unexpected request: ${path}`)
  })
}

const counter = () => document.querySelector('[data-catalog-count]')

describe('StoreApp discovery', () => {
  it('counts the visible catalog apps', async () => {
    vi.stubGlobal('fetch', storeFetch())
    renderPage(<StoreApp />)
    expect(await screen.findByText('2 apps')).toBeInTheDocument()
  })

  it('shows no count while the catalog is loading', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    )
    renderPage(<StoreApp />)
    expect(screen.getByRole('status', { name: 'Loading catalog' })).toBeInTheDocument()
    expect(counter()).toBeNull()
  })

  it('shows no count when the catalog fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const path = String(input)
        if (path.endsWith('/api/v1/catalog'))
          return jsonResponse({ error: { message: 'unavailable' } }, 503)
        if (path.endsWith('/api/v1/apps'))
          return jsonResponse({ applications: [], systemApplications: [] })
        throw new Error(`Unexpected request: ${path}`)
      }),
    )
    renderPage(<StoreApp />)
    expect(
      await screen.findByText('Catalog unavailable. Installed applications remain usable.'),
    ).toBeInTheDocument()
    expect(counter()).toBeNull()
  })

  it('clears the search, restores the catalog and returns focus', async () => {
    vi.stubGlobal('fetch', storeFetch())
    renderPage(<StoreApp />)
    const user = userEvent.setup()
    const input = await screen.findByRole('textbox', { name: 'Search applications' })
    await user.type(input, 'zzz')
    expect(await screen.findByText('No matching applications')).toBeInTheDocument()
    expect(counter()).toHaveTextContent('No results for "zzz"')

    await user.click(screen.getByRole('button', { name: 'Clear search' }))

    expect(input).toHaveValue('')
    expect(input).toHaveFocus()
    expect(screen.queryByText('No matching applications')).not.toBeInTheDocument()
    expect(await screen.findByText('2 apps')).toBeInTheDocument()
  })

  it('counts search results and combines them with the installed filter', async () => {
    vi.stubGlobal('fetch', storeFetch({ installed: [installedEntry('containers', 'Containers')] }))
    renderPage(<StoreApp />)
    const user = userEvent.setup()
    const input = await screen.findByRole('textbox', { name: 'Search applications' })

    await user.type(input, 'containers')
    expect(await screen.findByText('1 result for "containers"')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Installed' }))
    expect(await screen.findByText('1 result for "containers"')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(await screen.findByText('1 installed app')).toBeInTheDocument()
  })

  it('announces zero matches through the live status without moving focus', async () => {
    vi.stubGlobal('fetch', storeFetch())
    renderPage(<StoreApp />)
    const user = userEvent.setup()
    const input = await screen.findByRole('textbox', { name: 'Search applications' })
    await user.type(input, 'zzz')
    expect(await screen.findByText('No matching applications')).toBeInTheDocument()

    const status = counter()
    expect(status).not.toBeNull()
    expect(status).toHaveAttribute('role', 'status')
    expect(status).toHaveTextContent('No results for "zzz"')
    // The announcement is read out by the live region; focus stays in the search field.
    expect(input).toHaveFocus()
  })

  it('clears via the keyboard and returns focus to the search field', async () => {
    vi.stubGlobal('fetch', storeFetch())
    renderPage(<StoreApp />)
    const user = userEvent.setup()
    const input = await screen.findByRole('textbox', { name: 'Search applications' })
    await user.type(input, 'zzz')
    expect(await screen.findByText('No matching applications')).toBeInTheDocument()

    await user.tab()
    const clear = screen.getByRole('button', { name: 'Clear search' })
    expect(clear).toHaveFocus()
    await user.keyboard('{Enter}')

    expect(input).toHaveValue('')
    expect(input).toHaveFocus()
    expect(screen.queryByText('No matching applications')).not.toBeInTheDocument()
    expect(await screen.findByText('2 apps')).toBeInTheDocument()
  })

  it('hides the count when a catalog refresh fails and keeps the last known results', async () => {
    const mode: { current: 'ok' | 'fail' | 'hold' } = { current: 'ok' }
    vi.stubGlobal('fetch', refreshFetch({ mode }))
    renderPage(<StoreApp />)
    expect(await screen.findByText('2 apps')).toBeInTheDocument()

    mode.current = 'fail'
    window.dispatchEvent(new Event('visibilitychange'))

    expect(await screen.findByText('Could not refresh the catalog')).toBeInTheDocument()
    expect(screen.getByText('Showing last known results.')).toBeInTheDocument()
    expect(counter()).toBeNull()
    expect(document.querySelector('[data-catalog-app="containers"]')).not.toBeNull()
  })

  it('keeps the query, filter and focus when a catalog retry succeeds', async () => {
    const mode: { current: 'ok' | 'fail' | 'hold' } = { current: 'ok' }
    const hold: { release?: (response: Response) => void } = {}
    vi.stubGlobal(
      'fetch',
      refreshFetch({ installed: [installedEntry('containers', 'Containers')], mode, hold }),
    )
    renderPage(<StoreApp />)
    const user = userEvent.setup()
    expect(await screen.findByText('2 apps')).toBeInTheDocument()

    const input = screen.getByRole('textbox', { name: 'Search applications' })
    await user.type(input, 'containers')
    await user.click(screen.getByRole('button', { name: 'Installed' }))
    expect(await screen.findByText('1 result for "containers"')).toBeInTheDocument()

    mode.current = 'fail'
    window.dispatchEvent(new Event('visibilitychange'))
    expect(await screen.findByText('Could not refresh the catalog')).toBeInTheDocument()
    expect(counter()).toBeNull()

    mode.current = 'hold'
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    const retrying = await screen.findByRole('button', { name: 'Retrying…' })
    expect(retrying).toBeDisabled()

    await vi.waitFor(() => expect(hold.release).toBeDefined())
    hold.release?.(
      new Response(
        JSON.stringify({
          applications: [entry('containers', 'Containers'), entry('files', 'Files')],
          source: 'local',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    expect(await screen.findByText('1 result for "containers"')).toBeInTheDocument()
    expect(screen.queryByText('Could not refresh the catalog')).not.toBeInTheDocument()
    expect(input).toHaveValue('containers')
    expect(screen.getByRole('button', { name: 'Installed' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await vi.waitFor(() => expect(input).toHaveFocus())
  })

  it('keeps the stale banner when a catalog retry fails again', async () => {
    const mode: { current: 'ok' | 'fail' | 'hold' } = { current: 'ok' }
    vi.stubGlobal('fetch', refreshFetch({ mode }))
    renderPage(<StoreApp />)
    const user = userEvent.setup()
    expect(await screen.findByText('2 apps')).toBeInTheDocument()

    mode.current = 'fail'
    window.dispatchEvent(new Event('visibilitychange'))
    expect(await screen.findByText('Could not refresh the catalog')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByText('Could not refresh the catalog')).toBeInTheDocument()
    expect(screen.getByText('Showing last known results.')).toBeInTheDocument()
    expect(counter()).toBeNull()
    expect(document.querySelector('[data-catalog-app="containers"]')).not.toBeNull()
  })

  it('keeps focus off the search field when a background refresh succeeds after a failed retry', async () => {
    const mode: { current: 'ok' | 'fail' | 'hold' } = { current: 'ok' }
    vi.stubGlobal(
      'fetch',
      refreshFetch({ installed: [installedEntry('containers', 'Containers')], mode }),
    )
    renderPage(<StoreApp />)
    const user = userEvent.setup()
    expect(await screen.findByText('2 apps')).toBeInTheDocument()

    mode.current = 'fail'
    window.dispatchEvent(new Event('visibilitychange'))
    expect(await screen.findByText('Could not refresh the catalog')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByRole('button', { name: 'Retry' })
    expect(screen.getByText('Could not refresh the catalog')).toBeInTheDocument()

    // The user keeps working with the filters instead of waiting for the retry.
    await user.click(screen.getByRole('button', { name: 'Installed' }))
    expect(screen.getByRole('button', { name: 'Installed' })).toHaveFocus()

    // A later background refresh succeeds on its own.
    mode.current = 'ok'
    window.dispatchEvent(new Event('visibilitychange'))
    expect(await screen.findByText('1 installed app')).toBeInTheDocument()

    // The retry intent is spent; focus stays where the user put it.
    expect(screen.getByRole('button', { name: 'Installed' })).toHaveFocus()
  })

  it('hides the installed count when the registry refresh fails', async () => {
    let registryAvailable = true
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const path = String(input)
        if (path.endsWith('/api/v1/catalog'))
          return jsonResponse({
            applications: [entry('containers', 'Containers'), entry('files', 'Files')],
            source: 'local',
          })
        if (path.endsWith('/api/v1/apps')) {
          if (!registryAvailable) return jsonResponse({ error: { message: 'unavailable' } }, 503)
          return jsonResponse({
            applications: [installedEntry('containers', 'Containers')],
            systemApplications: [],
          })
        }
        throw new Error(`Unexpected request: ${path}`)
      }),
    )
    renderPage(<StoreApp />)
    const user = userEvent.setup()
    expect(await screen.findByText('2 apps')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Installed' }))
    expect(await screen.findByText('1 installed app')).toBeInTheDocument()

    registryAvailable = false
    window.dispatchEvent(new Event('visibilitychange'))

    expect(await screen.findByText('Could not refresh installed apps')).toBeInTheDocument()
    expect(counter()).toBeNull()
    expect(document.querySelector('[data-catalog-app="containers"]')).not.toBeNull()
  })
})

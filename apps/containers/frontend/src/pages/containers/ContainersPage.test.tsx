import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ContainerDetailsPage } from '@/pages/container-details'
import { jsonResponse, renderPage } from '@/shared/test/render'

import { ContainersPage } from './ContainersPage'

afterEach(() => vi.unstubAllGlobals())

const container = {
  id: 'abc123',
  name: 'jellyfin',
  image: 'jellyfin/jellyfin:latest',
  state: 'running',
  status: 'Up 2 hours',
  created_at: '2026-10-06T12:00:00Z',
}

const searchBox = () => screen.getByRole('textbox', { name: 'Search containers by name or image' })

function renderApp(initialPath = '/containers') {
  return renderPage(
    <Routes>
      <Route path="/containers" element={<ContainersPage />} />
      <Route path="/containers/:id" element={<ContainerDetailsPage />} />
    </Routes>,
    initialPath,
  )
}

describe('ContainersPage', () => {
  it('renders the container list', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => jsonResponse({ containers: [container] })),
    )
    renderPage(<ContainersPage />, '/containers')

    expect(await screen.findByRole('heading', { name: 'jellyfin' })).toBeInTheDocument()
    expect(screen.getByText('jellyfin/jellyfin:latest')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View details for jellyfin' })).toHaveAttribute(
      'href',
      '/containers/abc123',
    )
  })

  it('disables actions while a lifecycle mutation is pending', async () => {
    let finishMutation: (() => void) | undefined
    const mutationResponse = new Promise<Response>((resolve) => {
      finishMutation = () => resolve(new Response(null, { status: 204 }))
    })
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') return mutationResponse
      return jsonResponse({ containers: [container] })
    })
    vi.stubGlobal('fetch', fetchMock)
    renderPage(<ContainersPage />, '/containers')
    const user = userEvent.setup()

    const stopButton = await screen.findByRole('button', { name: 'Stop jellyfin' })
    await user.click(stopButton)
    expect(await screen.findByRole('button', { name: 'Stop jellyfin' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'More actions for jellyfin' })).toBeDisabled()

    finishMutation?.()
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/apps/containers/containers/abc123/stop',
        expect.objectContaining({ method: 'POST' }),
      ),
    )
  })

  it('renders a readable API error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        jsonResponse(
          { error: { code: 'DOCKER_UNAVAILABLE', message: 'Docker Engine is unavailable' } },
          503,
        ),
      ),
    )
    renderPage(<ContainersPage />, '/containers')

    expect(await screen.findByRole('alert')).toHaveTextContent('Docker is unavailable.')
  })
})

describe('ContainersPage discovery', () => {
  const exited = {
    ...container,
    id: 'def456',
    name: 'nextcloud',
    image: 'nextcloud:stable',
    state: 'exited',
    status: 'Exited (0) 5 minutes ago',
  }
  const paused = {
    ...container,
    id: 'ghi789',
    name: 'postgres',
    image: 'postgres:16',
    state: 'paused',
    status: 'Up 3 days (Paused)',
  }
  const all = [container, exited, paused]

  function stubList(containers = all) {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => jsonResponse({ containers })),
    )
  }

  it('searches by name and image case-insensitively without touching the network again', async () => {
    const fetchMock = vi.fn(() => jsonResponse({ containers: all }))
    vi.stubGlobal('fetch', fetchMock)
    renderPage(<ContainersPage />, '/containers')
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'jellyfin' })
    const callsBefore = fetchMock.mock.calls.length

    await user.type(searchBox(), '  NEXTCLOUD ')
    expect(screen.getByRole('heading', { name: 'nextcloud' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'jellyfin' })).not.toBeInTheDocument()
    expect(screen.getByText('Showing 1 of 3 containers')).toBeInTheDocument()
    expect(fetchMock.mock.calls.length).toBe(callsBefore)

    await user.clear(searchBox())
    await user.type(searchBox(), 'postgres:16')
    expect(screen.getByRole('heading', { name: 'postgres' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'jellyfin' })).not.toBeInTheDocument()
  })

  it('filters by state including other states', async () => {
    stubList()
    renderPage(<ContainersPage />, '/containers')
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'jellyfin' })

    await user.click(screen.getByRole('radio', { name: 'Stopped', exact: true }))
    expect(screen.getByRole('heading', { name: 'nextcloud' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'jellyfin' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'Other', exact: true }))
    expect(screen.getByRole('heading', { name: 'postgres' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'nextcloud' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'All', exact: true }))
    expect(screen.getByRole('heading', { name: 'jellyfin' })).toBeInTheDocument()
  })

  it('sorts by name and by status with deterministic ties', async () => {
    stubList([
      { ...container, id: 'z1', name: 'zeta' },
      { ...exited, id: 'a2', name: 'alpha' },
      { ...container, id: 'b3', name: 'beta', state: 'paused' },
    ])
    renderPage(<ContainersPage />, '/containers')
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'zeta' })

    await user.click(screen.getByRole('radio', { name: 'Name', exact: true }))
    expect(screen.getAllByRole('heading', { level: 2 }).map((node) => node.textContent)).toEqual([
      'alpha',
      'beta',
      'zeta',
    ])

    await user.click(screen.getByRole('radio', { name: 'Status', exact: true }))
    expect(screen.getAllByRole('heading', { level: 2 }).map((node) => node.textContent)).toEqual([
      'zeta',
      'beta',
      'alpha',
    ])
  })

  it('combines search, filter and sort together', async () => {
    stubList([
      { ...container, id: 'z1', name: 'webapp', image: 'repo/webapp:1', state: 'exited' },
      { ...container, id: 'a2', name: 'api', image: 'repo/api:1', state: 'exited' },
      { ...container, id: 'b3', name: 'webproxy', image: 'repo/webproxy:1', state: 'running' },
    ])
    renderPage(<ContainersPage />, '/containers')
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'webapp' })

    await user.type(searchBox(), 'repo')
    await user.click(screen.getByRole('radio', { name: 'Stopped', exact: true }))
    await user.click(screen.getByRole('radio', { name: 'Name', exact: true }))
    expect(screen.getAllByRole('heading', { level: 2 }).map((node) => node.textContent)).toEqual([
      'api',
      'webapp',
    ])
    expect(screen.getByText('Showing 2 of 3 containers')).toBeInTheDocument()
  })

  it('distinguishes an empty list from no matches and resets conditions', async () => {
    stubList([])
    renderPage(<ContainersPage />, '/containers')
    expect(await screen.findByRole('heading', { name: 'No containers found' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'No matches' })).not.toBeInTheDocument()
  })

  it('shows a no-matches state with an available reset', async () => {
    stubList()
    renderPage(<ContainersPage />, '/containers')
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'jellyfin' })

    await user.type(searchBox(), 'missing')
    expect(await screen.findByRole('heading', { name: 'No matches' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reset', exact: true })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reset filters' }))
    expect(await screen.findByRole('heading', { name: 'jellyfin' })).toBeInTheDocument()
    expect(searchBox()).toHaveValue('')
    expect(screen.queryByRole('heading', { name: 'No matches' })).not.toBeInTheDocument()
  })

  it('keeps the list and shows an alert when a background refresh fails', async () => {
    let calls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        calls += 1
        if (calls > 1)
          return jsonResponse(
            { error: { code: 'DOCKER_OPERATION_FAILED', message: 'refresh failed' } },
            500,
          )
        return jsonResponse({ containers: all })
      }),
    )
    renderPage(<ContainersPage />, '/containers')
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'jellyfin' })

    await user.click(screen.getByRole('button', { name: 'Refresh containers' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Showing the last loaded container list.',
    )
    expect(screen.getByRole('heading', { name: 'jellyfin' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'No matches' })).not.toBeInTheDocument()
  })

  it('preserves discovery conditions and focus when returning from details', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.startsWith('/api/apps/containers/containers/abc123'))
          return jsonResponse({
            ...container,
            started_at: '2026-10-06T12:01:00Z',
            restart_count: 0,
            ports: [],
          })
        return jsonResponse({ containers: all })
      }),
    )
    renderApp('/containers')
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'jellyfin' })

    await user.type(searchBox(), 'jelly')
    await user.click(screen.getByRole('radio', { name: 'Running', exact: true }))
    await user.click(screen.getByRole('link', { name: 'View details for jellyfin' }))
    await screen.findByRole('link', { name: 'Back to containers' })

    await user.click(screen.getByRole('link', { name: 'Back to containers' }))
    expect(searchBox()).toHaveValue('jelly')
    expect(screen.getByRole('radio', { name: 'Running', exact: true })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    expect(searchBox()).toHaveFocus()
    expect(screen.getByRole('heading', { name: 'jellyfin' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'nextcloud' })).not.toBeInTheDocument()
  })
})

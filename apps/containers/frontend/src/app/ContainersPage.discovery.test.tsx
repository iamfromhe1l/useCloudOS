import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ContainersPage } from '@/pages/containers'
import { jsonResponse, renderPage } from '@/shared/test/render'

import { all, container, searchBox, stubList } from './testHelpers'

afterEach(() => vi.unstubAllGlobals())

describe('ContainersPage discovery', () => {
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
      { ...all[1], id: 'a2', name: 'alpha' },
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

    await user.click(screen.getByRole('button', { name: 'Reset all' }))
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

  it('recovers from a failed background refresh with Retry', async () => {
    let calls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        calls += 1
        if (calls === 2)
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

    // Retry succeeds and clears the alert.
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(screen.getByRole('heading', { name: 'jellyfin' })).toBeInTheDocument()
  })
})

it('counts the whole inventory while filtering, including unclassified state', async () => {
  stubList([...all, { ...container, id: 'new', name: 'new workload', state: '', status: '' }])
  renderPage(<ContainersPage />, '/containers')
  const summary = await screen.findByRole('region', { name: 'Container states' })
  const user = userEvent.setup()
  await user.click(screen.getByRole('radio', { name: 'Other' }))
  expect(screen.getByText('Unknown')).toBeVisible()
  expect(screen.getByText('Showing 2 of 4 containers')).toBeVisible()
  expect(summary).toHaveTextContent('1 Running')
  expect(summary).toHaveTextContent('1 Stopped')
  expect(summary).toHaveTextContent('2 Other')
})

it('announces a failed refresh before saved counts and clears the warning on recovery', async () => {
  let fail = false
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      fail
        ? jsonResponse({ error: { code: 'DOCKER_UNAVAILABLE', message: 'Offline' } }, 503)
        : jsonResponse({ containers: all }),
    ),
  )
  renderPage(<ContainersPage />)
  const user = userEvent.setup()
  const summary = await screen.findByRole('region', { name: 'Container states' })
  fail = true
  await user.click(screen.getByRole('button', { name: 'Refresh containers' }))
  const warning = await screen.findByRole('alert')
  expect(warning.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(summary).toHaveAttribute('data-saved', 'true')
  expect(screen.getByText('running').className).not.toContain('bg-success-container')
  fail = false
  await user.click(screen.getByRole('button', { name: 'Retry' }))
  await waitFor(() => expect(summary).toHaveAttribute('data-saved', 'false'))
  expect(screen.queryByRole('alert')).toBeNull()
})

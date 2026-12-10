import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ContainerDetailsPage } from '@/pages/container-details'
import { ContainersPage } from '@/pages/containers'
import { renderPage, renderPageWithNavigate } from '@/shared/test/render'

import { renderApp, searchBox, stubList, stubListAndDetails } from './testHelpers'

afterEach(() => vi.unstubAllGlobals())

describe('ContainersPage discovery navigation', () => {
  it('preserves discovery conditions and focus when returning from details', async () => {
    stubListAndDetails()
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
    // Focus returns to the activated container row, not the search field.
    expect(screen.getByRole('heading', { name: 'jellyfin' }).closest('article')).toHaveFocus()
    expect(screen.getByRole('heading', { name: 'jellyfin' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'nextcloud' })).not.toBeInTheDocument()
  })

  it('carries discovery conditions through the card menu Open details', async () => {
    stubListAndDetails()
    renderApp('/containers')
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'jellyfin' })

    await user.type(searchBox(), 'jelly')
    await user.click(screen.getByRole('radio', { name: 'Running', exact: true }))

    // Enter details through the card's More actions menu instead of the link, so
    // the menu navigation must carry the discovery conditions and focus too.
    await user.click(screen.getByRole('button', { name: 'More actions for jellyfin' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Open details' }))
    await screen.findByRole('link', { name: 'Back to containers' })

    await user.click(screen.getByRole('link', { name: 'Back to containers' }))
    expect(searchBox()).toHaveValue('jelly')
    expect(screen.getByRole('radio', { name: 'Running', exact: true })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    expect(screen.getByRole('heading', { name: 'jellyfin' }).closest('article')).toHaveFocus()
  })

  it('restores discovery conditions on browser Back without the Back button', async () => {
    stubListAndDetails()
    const { getNavigate } = renderPageWithNavigate(
      <Routes>
        <Route path="/containers" element={<ContainersPage />} />
        <Route path="/containers/:id" element={<ContainerDetailsPage />} />
      </Routes>,
      '/containers',
    )
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'jellyfin' })

    await user.type(searchBox(), 'jelly')
    await user.click(screen.getByRole('radio', { name: 'Running', exact: true }))
    await user.click(screen.getByRole('radio', { name: 'Name', exact: true }))
    await user.click(screen.getByRole('link', { name: 'View details for jellyfin' }))
    await screen.findByRole('link', { name: 'Back to containers' })

    // Emulate browser Back instead of the explicit Back button. Conditions live
    // in the list route's search, so the router restores them on Back.
    act(() => getNavigate()(-1))

    expect(searchBox()).toHaveValue('jelly')
    expect(screen.getByRole('radio', { name: 'Running', exact: true })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    expect(screen.getByRole('radio', { name: 'Name', exact: true })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    expect(screen.getByRole('heading', { name: 'jellyfin' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'nextcloud' })).not.toBeInTheDocument()
  })

  it('rebuilds list conditions from the details URL when history state is absent', async () => {
    stubListAndDetails()
    const { getNavigate } = renderPageWithNavigate(
      <Routes>
        <Route path="/containers" element={<ContainersPage />} />
        <Route path="/containers/:id" element={<ContainerDetailsPage />} />
      </Routes>,
      '/containers',
    )
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'jellyfin' })

    // The shell replays browser Back/Forward by re-navigating the internal router
    // from the shell URL, which carries the conditions in the search but not the
    // history state. The Back control must rebuild the list URL from the details
    // route's own search instead of the lost state.
    act(() => getNavigate()('/containers/abc123?query=jelly&filter=running'))
    await screen.findByRole('link', { name: 'Back to containers' })

    await user.click(screen.getByRole('link', { name: 'Back to containers' }))
    expect(searchBox()).toHaveValue('jelly')
    expect(screen.getByRole('radio', { name: 'Running', exact: true })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    expect(screen.getByRole('heading', { name: 'jellyfin' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'nextcloud' })).not.toBeInTheDocument()
  })

  it('restores focus with an empty query and a single filter', async () => {
    stubListAndDetails()
    renderApp('/containers')
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'jellyfin' })

    // No query text, only a filter selected. The old focus effect keyed off a
    // non-empty query and would skip this case; focus must still return.
    await user.click(screen.getByRole('radio', { name: 'Running', exact: true }))
    await user.click(screen.getByRole('link', { name: 'View details for jellyfin' }))
    await screen.findByRole('link', { name: 'Back to containers' })

    await user.click(screen.getByRole('link', { name: 'Back to containers' }))

    expect(searchBox()).toHaveValue('')
    expect(screen.getByRole('radio', { name: 'Running', exact: true })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    expect(screen.getByRole('heading', { name: 'jellyfin' }).closest('article')).toHaveFocus()
  })

  it('falls back to the search field when the focused container is gone', async () => {
    stubListAndDetails()
    const { getNavigate } = renderPageWithNavigate(
      <Routes>
        <Route path="/containers" element={<ContainersPage />} />
        <Route path="/containers/:id" element={<ContainerDetailsPage />} />
      </Routes>,
      '/containers',
    )
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'jellyfin' })

    await user.click(screen.getByRole('link', { name: 'View details for jellyfin' }))
    await screen.findByRole('link', { name: 'Back to containers' })

    // Return carrying the focused id, but with a filter that hides the running
    // container, so the focused row no longer exists. Focus must fall back to
    // the search field instead of throwing or focusing nothing.
    act(() => getNavigate()('/containers?filter=stopped', { state: { focus: 'abc123' } }))

    await waitFor(() => expect(searchBox()).toHaveFocus())
    expect(screen.getByRole('radio', { name: 'Stopped', exact: true })).toHaveAttribute(
      'aria-checked',
      'true',
    )
  })

  it('returns focus to the search field after clearing via keyboard', async () => {
    stubList()
    renderPage(<ContainersPage />, '/containers')
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'jellyfin' })

    await user.type(searchBox(), 'jelly')
    // The clear button unmounts once the query is empty, so keyboard activation
    // must hand focus back to the search field instead of dropping it to body.
    const clearButton = screen.getByRole('button', { name: 'Clear search' })
    clearButton.focus()
    await user.keyboard('{enter}')

    expect(searchBox()).toHaveValue('')
    expect(searchBox()).toHaveFocus()
  })

  it('returns focus to the search field after Reset', async () => {
    stubList()
    renderPage(<ContainersPage />, '/containers')
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'jellyfin' })

    await user.click(screen.getByRole('radio', { name: 'Running', exact: true }))
    await user.click(screen.getByRole('button', { name: 'Reset', exact: true }))

    expect(searchBox()).toHaveValue('')
    expect(searchBox()).toHaveFocus()
  })

  it('presents container identity, activity and technical information once', async () => {
    stubListAndDetails()
    renderApp('/containers/abc123')
    const overview = await screen.findByRole('region', { name: 'Container overview' })
    expect(screen.getAllByRole('heading', { name: 'jellyfin', exact: true })).toHaveLength(1)
    expect(screen.getAllByText('jellyfin/jellyfin:latest', { exact: true })).toHaveLength(1)
    expect(screen.getAllByText('running', { exact: true })).toHaveLength(1)
    expect(overview).toHaveTextContent('Activity')
    expect(overview).toHaveTextContent('Last started')
    expect(overview).toHaveTextContent('Restarts')
    expect(overview).toHaveTextContent('Technical details')
    expect(overview).toHaveTextContent('Container ID')
    expect(overview).toHaveTextContent('abc123')
  })

  it('returns focus to the search field after Reset all', async () => {
    stubList()
    renderPage(<ContainersPage />, '/containers')
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'jellyfin' })

    await user.type(searchBox(), 'missing')
    await screen.findByRole('heading', { name: 'No matches' })
    await user.click(screen.getByRole('button', { name: 'Reset all' }))

    expect(await screen.findByRole('heading', { name: 'jellyfin' })).toBeInTheDocument()
    expect(searchBox()).toHaveFocus()
  })

  it('announces the result counter via an accessible status', async () => {
    stubList()
    renderPage(<ContainersPage />, '/containers')
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'jellyfin' })

    await user.click(screen.getByRole('radio', { name: 'Running', exact: true }))
    expect(screen.getByRole('status')).toHaveTextContent('Showing 1 of 3 containers')
  })
})

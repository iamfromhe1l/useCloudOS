import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { jsonResponse, renderPage } from '@/shared/test/render'

import { counter, entry, installedEntry } from './store.test.fixtures'
import { StoreApp } from './StoreApp'

afterEach(() => vi.unstubAllGlobals())

function fixture(initialEmpty = false) {
  const state = { catalogAvailable: true, registryAvailable: true }
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const path = String(input)
      if (path.endsWith('/api/v1/catalog'))
        return state.catalogAvailable
          ? jsonResponse({
              applications: initialEmpty ? [] : [entry('files', 'Files')],
              source: 'local',
            })
          : jsonResponse({ error: { message: 'unavailable' } }, 503)
      if (path.endsWith('/api/v1/apps'))
        return state.registryAvailable
          ? jsonResponse({
              applications: [installedEntry('files', 'Files')],
              systemApplications: [],
            })
          : jsonResponse({ error: { message: 'unavailable' } }, 503)
      throw new Error('Unexpected request: ' + path)
    }),
  )
  renderPage(<StoreApp />)
  return state
}

describe('Store stale empty results', () => {
  it('does not claim zero current search matches after catalog refresh failure and recovers', async () => {
    const state = fixture()
    const user = userEvent.setup()
    await screen.findByText('1 app')
    const input = screen.getByRole('textbox', { name: 'Search applications' })
    await user.type(input, 'zzz')
    expect(await screen.findByText('No matching applications')).toBeInTheDocument()
    state.catalogAvailable = false
    window.dispatchEvent(new Event('visibilitychange'))
    expect(await screen.findByText('No matches in last known results')).toBeInTheDocument()
    expect(screen.queryByText('No matching applications')).not.toBeInTheDocument()
    expect(counter()).toBeNull()
    expect(input).toHaveFocus()

    state.catalogAvailable = true
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('No matching applications')).toBeInTheDocument()
    expect(counter()).toHaveTextContent('No results for "zzz"')
    await vi.waitFor(() => expect(input).toHaveFocus())
    await user.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(await screen.findByText('1 app')).toBeInTheDocument()
  })

  it('distinguishes cached empty catalog from a confirmed empty catalog', async () => {
    const state = fixture(true)
    expect(await screen.findByText('Local catalog is empty')).toBeInTheDocument()
    state.catalogAvailable = false
    window.dispatchEvent(new Event('visibilitychange'))
    expect(await screen.findByText('No apps in last known results')).toBeInTheDocument()
    expect(screen.queryByText('Local catalog is empty')).not.toBeInTheDocument()
    expect(counter()).toBeNull()
  })

  it('does not assert a current empty installed search when registry refresh fails', async () => {
    const state = fixture()
    const user = userEvent.setup()
    await screen.findByText('1 app')
    await user.click(screen.getByRole('button', { name: 'Installed' }))
    const input = screen.getByRole('textbox', { name: 'Search applications' })
    await user.type(input, 'zzz')
    expect(await screen.findByText('No matching applications')).toBeInTheDocument()
    state.registryAvailable = false
    window.dispatchEvent(new Event('visibilitychange'))
    expect(await screen.findByText('No matches in last known results')).toBeInTheDocument()
    expect(screen.queryByText('No matching applications')).not.toBeInTheDocument()
    expect(counter()).toBeNull()
    await user.click(screen.getByRole('button', { name: 'All apps' }))
    expect(await screen.findByText('No matching applications')).toBeInTheDocument()
    expect(counter()).toHaveTextContent('No results for "zzz"')
  })
})

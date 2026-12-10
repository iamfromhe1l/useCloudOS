import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { jsonResponse, renderPage } from '@/shared/test/render'

import { entry, installedEntry } from './store.test.fixtures'
import { StoreApp } from './StoreApp'

afterEach(() => vi.unstubAllGlobals())

describe('Catalog detail read status', () => {
  it('does not infer installation state from a failed registry and recovers', async () => {
    let failed = true
    const candidate = entry('containers', 'Containers')
    candidate.manifest.permissions = ['docker.read']
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const path = String(input)
        if (path.endsWith('/api/v1/catalog'))
          return jsonResponse({ applications: [candidate], source: 'local' })
        if (path.endsWith('/api/v1/apps'))
          return failed
            ? jsonResponse({ error: { message: 'unavailable' } }, 503)
            : jsonResponse({
                applications: [installedEntry('containers', 'Containers')],
                systemApplications: [],
              })
        if (path.endsWith('/api/v1/session')) return jsonResponse({ role: 'user' })
        throw new Error('Unexpected request: ' + path)
      }),
    )
    renderPage(<StoreApp />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /Containers/ }))
    expect(
      await screen.findByText('Installation and update status are unknown.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/before installing/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Install' })).not.toBeInTheDocument()
    expect(screen.getAllByText('Read Docker containers', { exact: true })).toHaveLength(1)
    failed = false
    await user.click(screen.getByRole('button', { name: 'Retry installed apps' }))
    expect(await screen.findByText(/not your current grants/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open' })).toBeInTheDocument()
    expect(
      screen.queryByText('Installation and update status are unknown.'),
    ).not.toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'All applications' })).toHaveFocus(),
    )
  })

  it('qualifies cached catalog metadata and verification until a successful retry', async () => {
    let failed = false
    const candidate = entry('containers', 'Containers')
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const path = String(input)
        if (path.endsWith('/api/v1/catalog'))
          return failed
            ? jsonResponse({ error: { message: 'unavailable' } }, 503)
            : jsonResponse({ applications: [candidate], source: 'local' })
        if (path.endsWith('/api/v1/apps'))
          return jsonResponse({ applications: [], systemApplications: [] })
        if (path.endsWith('/api/v1/session')) return jsonResponse({ role: 'user' })
        throw new Error('Unexpected request: ' + path)
      }),
    )
    renderPage(<StoreApp />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /Containers/ }))
    expect(
      await screen.findByText('Review and grant requested access before installing.'),
    ).toBeInTheDocument()
    failed = true
    window.dispatchEvent(new Event('visibilitychange'))
    expect(await screen.findByText(/Showing last known package information/)).toBeInTheDocument()
    expect(screen.getAllByText('Last known verification status', { exact: true })).toHaveLength(2)
    expect(
      screen.getByText('No permissions requested in the last known package information.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Install' })).not.toBeInTheDocument()
    failed = false
    await user.click(screen.getByRole('button', { name: 'Retry catalog' }))
    expect(
      await screen.findByText('Review and grant requested access before installing.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Install' })).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'All applications' })).toHaveFocus(),
    )
  })
})

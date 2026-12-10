import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { jsonResponse, renderPage } from '@/shared/test/render'

import { entry, installedEntry, refreshFetch } from './store.test.fixtures'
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

  it('preserves keyboard focus through a pending and failed catalog Retry, then restores Back', async () => {
    const mode: { current: 'ok' | 'fail' | 'hold' } = { current: 'ok' }
    const hold: { release?: (response: Response) => void } = {}
    vi.stubGlobal('fetch', refreshFetch({ mode, hold }))
    renderPage(<StoreApp />)
    const user = userEvent.setup()
    await screen.findByText('2 apps')
    await user.click(screen.getByRole('button', { name: /Containers/ }))

    mode.current = 'fail'
    window.dispatchEvent(new Event('visibilitychange'))
    const retry = await screen.findByRole('button', { name: 'Retry catalog' })

    // A keyboard-driven Retry stays focusable while pending, then fails.
    mode.current = 'hold'
    retry.focus()
    await user.keyboard('{Enter}')
    const pending = await screen.findByRole('button', { name: 'Retrying catalog…' })
    expect(pending).toHaveAttribute('aria-disabled', 'true')
    expect(pending).toHaveFocus()
    await vi.waitFor(() => expect(hold.release).toBeDefined())
    hold.release?.(
      new Response(JSON.stringify({ error: { message: 'unavailable' } }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    // The failed Retry settles without losing focus; the control is re-enabled.
    const retryAgain = await screen.findByRole('button', { name: 'Retry catalog' })
    expect(retryAgain).toHaveFocus()
    expect(retryAgain).not.toHaveAttribute('aria-disabled', 'true')

    // A later keyboard Retry succeeds and returns focus to Back.
    mode.current = 'ok'
    await user.keyboard('{Enter}')
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'All applications' })).toHaveFocus(),
    )
  })

  it('does not move focus when a background catalog refresh recovers after a failed Retry', async () => {
    const mode: { current: 'ok' | 'fail' | 'hold' } = { current: 'ok' }
    vi.stubGlobal('fetch', refreshFetch({ mode }))
    renderPage(<StoreApp />)
    const user = userEvent.setup()
    await screen.findByText('2 apps')
    await user.click(screen.getByRole('button', { name: /Containers/ }))

    mode.current = 'fail'
    window.dispatchEvent(new Event('visibilitychange'))
    const retry = await screen.findByRole('button', { name: 'Retry catalog' })

    // The failed Retry settles and drops its intent.
    await user.click(retry)
    await screen.findByRole('button', { name: 'Retry catalog' })

    // The user keeps working elsewhere instead of waiting for the retry.
    const back = screen.getByRole('button', { name: 'All applications' })
    back.focus()

    // A later background refresh succeeds on its own.
    mode.current = 'ok'
    window.dispatchEvent(new Event('visibilitychange'))
    expect(
      await screen.findByText('Review and grant requested access before installing.'),
    ).toBeInTheDocument()

    // Background recovery must not steal focus from the user's current element.
    expect(back).toHaveFocus()
  })
})

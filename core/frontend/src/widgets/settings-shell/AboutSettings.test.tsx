import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { systemKeys } from '@/entities/system'
import { renderPage } from '@/shared/test/render'

import { AboutSettings } from './SystemSettings'

afterEach(() => {
  vi.unstubAllGlobals()
})

const fullBuild = {
  version: 'v0.4.0-rc.1',
  commit: '299a433e11d5',
  build_time: '2026-12-04T06:35:00Z',
}

function stubVersion(payload: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    ),
  )
}

function stubClipboard(value: { writeText: (text: string) => Promise<void> } | undefined) {
  vi.stubGlobal('navigator', Object.create(navigator, { clipboard: { value, configurable: true } }))
}

const FIRST_BUILD = {
  version: 'v0.3.0',
  commit: 'a1b2c3d4e5f',
  build_time: '2026-12-01T00:00:00Z',
}
const SECOND_BUILD = {
  version: 'v0.4.0',
  commit: 'f6e5d4c3b2a',
  build_time: '2026-12-09T00:00:00Z',
}

const jsonHeaders = { 'Content-Type': 'application/json' }

function ok(build: unknown) {
  return new Response(JSON.stringify(build), { status: 200, headers: jsonHeaders })
}

function unavailable() {
  return new Response(JSON.stringify({ error: { message: 'Fixture failure' } }), {
    status: 503,
    headers: jsonHeaders,
  })
}

describe('AboutSettings build info copy', () => {
  it('copies version, commit and build time only on user action', async () => {
    stubVersion(fullBuild)
    const writeText = vi.fn().mockResolvedValue(undefined)
    stubClipboard({ writeText })
    renderPage(<AboutSettings />)
    fireEvent.click(await screen.findByRole('button', { name: 'Copy build info' }))
    expect(await screen.findByText('Copied build info to the clipboard.')).toBeVisible()
    expect(writeText).toHaveBeenCalledWith(
      'Version: v0.4.0-rc.1\nCommit: 299a433e11d5\nBuild time (UTC): 2026-12-04T06:35:00Z',
    )
  })

  it('marks unrecorded commit and build time explicitly when copying', async () => {
    stubVersion({ version: 'dev', commit: 'unknown', build_time: 'unknown' })
    const writeText = vi.fn().mockResolvedValue(undefined)
    stubClipboard({ writeText })
    renderPage(<AboutSettings />)
    fireEvent.click(await screen.findByRole('button', { name: 'Copy build info' }))
    expect(writeText).toHaveBeenCalledWith(
      'Version: dev\nCommit: Not recorded\nBuild time (UTC): Not recorded',
    )
  })

  it('reports failure when the browser blocks the clipboard', async () => {
    stubVersion(fullBuild)
    const writeText = vi.fn().mockRejectedValue(new Error('NotAllowedError'))
    stubClipboard({ writeText })
    renderPage(<AboutSettings />)
    fireEvent.click(await screen.findByRole('button', { name: 'Copy build info' }))
    expect(
      await screen.findByText('Copy failed. Your browser blocked clipboard access.'),
    ).toBeVisible()
  })

  it('disables copy and explains why when the clipboard API is unavailable', async () => {
    stubVersion(fullBuild)
    stubClipboard(undefined)
    renderPage(<AboutSettings />)
    expect(await screen.findByRole('button', { name: 'Copy build info' })).toBeDisabled()
    expect(screen.getByText('Clipboard unavailable')).toBeVisible()
  })
})

describe('AboutSettings read-only states', () => {
  it('shows a reading status while the version request is pending', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    )
    renderPage(<AboutSettings />)
    expect(await screen.findByText('Reading the running Core build…')).toBeVisible()
    expect(screen.getByText('Material Color Utilities · Tonal Spot')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Copy build info' })).toBeNull()
  })

  it('contains a failed version request and offers Retry', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ error: { message: 'Fixture failure' } }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          }),
        ),
      ),
    )
    renderPage(<AboutSettings />)
    expect(await screen.findByText('Could not read the running Core build.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeVisible()
    expect(screen.queryByText('Fixture failure')).toBeNull()
    expect(screen.getByText('Material Color Utilities · Tonal Spot')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Copy build info' })).toBeNull()
  })

  it('Retry reads the version endpoint again and shows the build', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(
        ok({ version: 'v0.4.0-rc.1', commit: '299a433e11d5', build_time: 'unknown' }),
      )
    vi.stubGlobal('fetch', fetchMock)
    renderPage(<AboutSettings />)
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('v0.4.0-rc.1')).toBeVisible()
    expect(screen.getByText('299a433e11d5')).toBeVisible()
    expect(screen.getAllByText('Not recorded')).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('shows unrecorded commit and build time for a development build', async () => {
    stubVersion({ version: 'dev', commit: 'unknown', build_time: 'unknown' })
    stubClipboard({ writeText: vi.fn().mockResolvedValue(undefined) })
    renderPage(<AboutSettings />)
    expect(await screen.findByText('dev')).toBeVisible()
    expect(screen.getAllByText('Not recorded')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Copy build info' })).toBeVisible()
  })
})

describe('AboutSettings stale build after a failed re-read', () => {
  it('keeps the last confirmed build marked, hides copy, and advances on Retry', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(ok(FIRST_BUILD))
      .mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(ok(SECOND_BUILD))
    vi.stubGlobal('fetch', fetchMock)
    render(
      <QueryClientProvider client={queryClient}>
        <AboutSettings />
      </QueryClientProvider>,
    )

    expect(await screen.findByText('v0.3.0')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Copy build info' })).toBeVisible()
    expect(screen.queryByText('Last confirmed build')).toBeNull()

    await queryClient.refetchQueries({ queryKey: systemKeys.buildVersion })
    expect(await screen.findByText('Last confirmed build')).toBeVisible()
    expect(
      screen.getByText('The latest read failed, so this build is not confirmed as current.'),
    ).toBeVisible()
    expect(screen.getByText('v0.3.0')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Copy build info' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('v0.4.0')).toBeVisible()
    expect(screen.queryByText('Last confirmed build')).toBeNull()
    expect(screen.getByRole('button', { name: 'Copy build info' })).toBeVisible()
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
})

describe('AboutSettings keyboard Retry and focus recovery', () => {
  it('activates Retry with the keyboard and restores focus to copy after a stale re-read succeeds', async () => {
    const user = userEvent.setup()
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(ok(FIRST_BUILD))
      .mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(ok(SECOND_BUILD))
    vi.stubGlobal('fetch', fetchMock)
    render(
      <QueryClientProvider client={queryClient}>
        <AboutSettings />
      </QueryClientProvider>,
    )

    await screen.findByText('v0.3.0')
    await queryClient.refetchQueries({ queryKey: systemKeys.buildVersion })
    await screen.findByText('Last confirmed build')

    const retry = screen.getByRole('button', { name: 'Retry' })
    retry.focus()
    expect(document.activeElement).toBe(retry)
    await user.keyboard('{Enter}')

    expect(await screen.findByText('v0.4.0')).toBeVisible()
    expect(screen.queryByText('Last confirmed build')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Copy build info' }))
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('restores focus to copy when Retry succeeds from the read-error state', async () => {
    const user = userEvent.setup()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(ok(SECOND_BUILD))
    vi.stubGlobal('fetch', fetchMock)
    renderPage(<AboutSettings />)

    await screen.findByText('Could not read the running Core build.')
    const retry = screen.getByRole('button', { name: 'Retry' })
    retry.focus()
    expect(document.activeElement).toBe(retry)
    await user.keyboard('{Enter}')

    expect(await screen.findByText('v0.4.0')).toBeVisible()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Copy build info' }))
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

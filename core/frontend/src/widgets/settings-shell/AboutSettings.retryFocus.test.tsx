import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { systemKeys } from '@/entities/system'

import { AboutSettings } from './SystemSettings'

afterEach(() => {
  vi.unstubAllGlobals()
})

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

function stubClipboard(value: { writeText: (text: string) => Promise<void> } | undefined) {
  vi.stubGlobal('navigator', Object.create(navigator, { clipboard: { value, configurable: true } }))
}

describe('AboutSettings focus recovery regressions', () => {
  it('does not move focus when a background refetch recovers after a failed Retry', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(ok(SECOND_BUILD))
    vi.stubGlobal('fetch', fetchMock)
    render(
      <QueryClientProvider client={queryClient}>
        <AboutSettings />
      </QueryClientProvider>,
    )

    await screen.findByText('Could not read the running Core build.')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    // The failed Retry must settle before the background refetch is
    // triggered; while a refetch is in flight react-query reuses it.
    await vi.waitFor(() =>
      expect(queryClient.getQueryState(systemKeys.buildVersion)?.fetchStatus).toBe('idle'),
    )
    // The failed Retry settled and dropped its intent; a later background
    // recovery must not steal focus from the user's current element.
    await queryClient.refetchQueries({ queryKey: systemKeys.buildVersion })
    expect(await screen.findByText('v0.4.0')).toBeVisible()
    expect(document.activeElement).not.toBe(screen.getByRole('button', { name: 'Copy build info' }))
  })

  it('keeps focus on the user element when a pending Retry recovers elsewhere', async () => {
    const user = userEvent.setup()
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    let resolveRead: (response: Response) => void = () => {}
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(unavailable())
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveRead = resolve
          }),
      )
    vi.stubGlobal('fetch', fetchMock)
    render(
      <QueryClientProvider client={queryClient}>
        <>
          <button type="button">Elsewhere</button>
          <AboutSettings />
        </>
      </QueryClientProvider>,
    )

    await screen.findByText('Could not read the running Core build.')
    const retry = screen.getByRole('button', { name: 'Retry' })
    retry.focus()
    await user.keyboard('{Enter}')
    expect(await screen.findByText('Retrying the build read…')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Retry' })).toHaveAttribute('aria-disabled', 'true')

    const elsewhere = screen.getByRole('button', { name: 'Elsewhere' })
    elsewhere.focus()
    resolveRead(ok(SECOND_BUILD))

    expect(await screen.findByText('v0.4.0')).toBeVisible()
    expect(screen.queryByText('Retrying the build read…')).toBeNull()
    expect(document.activeElement).toBe(elsewhere)
  })

  it('marks an in-flight Retry pending and restores focus to copy on success', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    let resolveRead: (response: Response) => void = () => {}
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(unavailable())
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveRead = resolve
          }),
      )
    vi.stubGlobal('fetch', fetchMock)
    stubClipboard({ writeText: vi.fn().mockResolvedValue(undefined) })
    render(
      <QueryClientProvider client={queryClient}>
        <AboutSettings />
      </QueryClientProvider>,
    )

    await screen.findByText('Could not read the running Core build.')
    const retry = screen.getByRole('button', { name: 'Retry' })
    retry.focus()
    fireEvent.click(retry)
    expect(await screen.findByText('Retrying the build read…')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Retry' })).toHaveAttribute('aria-disabled', 'true')

    resolveRead(ok(SECOND_BUILD))
    expect(await screen.findByText('v0.4.0')).toBeVisible()
    expect(screen.queryByText('Retrying the build read…')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Copy build info' }))
  })
})

describe('AboutSettings copy feedback identity', () => {
  it('drops copy feedback when the displayed build identity changes', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(ok(FIRST_BUILD))
      .mockResolvedValueOnce(ok(SECOND_BUILD))
    vi.stubGlobal('fetch', fetchMock)
    const writeText = vi.fn().mockResolvedValue(undefined)
    stubClipboard({ writeText })
    render(
      <QueryClientProvider client={queryClient}>
        <AboutSettings />
      </QueryClientProvider>,
    )

    await screen.findByText('v0.3.0')
    fireEvent.click(await screen.findByRole('button', { name: 'Copy build info' }))
    expect(await screen.findByText('Copied build info to the clipboard.')).toBeVisible()

    await queryClient.refetchQueries({ queryKey: systemKeys.buildVersion })
    expect(await screen.findByText('v0.4.0')).toBeVisible()
    expect(screen.queryByText('Copied build info to the clipboard.')).toBeNull()
  })
})

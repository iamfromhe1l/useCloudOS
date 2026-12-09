import { fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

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
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: 'Fixture failure' } }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ version: 'v0.4.0-rc.1', commit: '299a433e11d5', build_time: 'unknown' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
    vi.stubGlobal('fetch', fetchMock)
    renderPage(<AboutSettings />)
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('v0.4.0-rc.1')).toBeVisible()
    expect(screen.getByText('299a433e11d5')).toBeVisible()
    expect(screen.getAllByText('Not recorded')).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

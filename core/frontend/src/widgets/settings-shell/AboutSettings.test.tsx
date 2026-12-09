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

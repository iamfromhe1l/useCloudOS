import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { jsonResponse, renderPage } from '@/shared/test/render'

import { ControlCenterContent } from './ControlCenterContent'

vi.mock('@/shared/config/theme', () => ({
  useTheme: () => ({ resolvedMode: 'light', setMode: vi.fn() }),
}))
afterEach(() => vi.unstubAllGlobals())

const disk = {
  mount_point: '/',
  filesystem: 'ext4',
  total_bytes: 100,
  used_bytes: 50,
  available_bytes: 50,
  usage_percent: 50,
}

function fixture(path: string, filesystems = [disk]) {
  if (path.endsWith('/system/info'))
    return {
      hostname: 'fixture-host',
      os: { name: 'Debian', version: '13' },
      kernel: { release: '6.12', architecture: 'amd64' },
      uptime_seconds: 1,
    }
  if (path.endsWith('/apps')) return { applications: [], systemApplications: [] }
  if (path.endsWith('/storage/filesystems')) return { filesystems }
  if (path.endsWith('/notifications')) return { notifications: [] }
  throw new Error('Unexpected request: ' + path)
}
const unavailable = () => jsonResponse({ error: { message: 'unavailable' } }, 503)

describe('Control Center query truthfulness', () => {
  it('shows pending rather than online, zero or empty notifications', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    )
    renderPage(<ControlCenterContent />)
    expect(screen.getByText('Checking')).toBeVisible()
    expect(screen.getByText('Checking applications…')).toBeVisible()
    expect(screen.getByText('Checking system storage…')).toBeVisible()
    expect(screen.getByText('Loading notifications…')).toBeVisible()
    expect(screen.queryByText('0 installed')).not.toBeInTheDocument()
  })

  it('distinguishes failed registry from healthy system and empty notifications', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) =>
        String(input).endsWith('/apps') ? unavailable() : jsonResponse(fixture(String(input))),
      ),
    )
    renderPage(<ControlCenterContent />)
    expect(await screen.findByText('Application registry unavailable')).toBeVisible()
    expect(await screen.findByText('Responding')).toBeVisible()
    expect(await screen.findByText('No recent system events')).toBeVisible()
    expect(screen.queryByText('0 installed')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry applications' })).toBeVisible()
  })
  it.each(
    [
      [{ ...disk, total_bytes: 0 }],
      [{ ...disk, available_bytes: -1 }],
      [{ ...disk, available_bytes: 101 }],
      [{ ...disk, usage_percent: 101 }],
      [{ ...disk, mount_point: '/data' }],
      [],
    ].map((filesystems) => ({ filesystems })),
  )('does not report unsupported system storage $filesystems', async ({ filesystems }) => {
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => jsonResponse(fixture(String(input), filesystems))),
    )
    renderPage(<ControlCenterContent />)
    expect(await screen.findByText('System storage not reported')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Retry system storage' })).toBeVisible()
  })

  it('labels cached values and zero as last known, then recovers without moving focus', async () => {
    let fail = false
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) =>
        fail ? unavailable() : jsonResponse(fixture(String(input))),
      ),
    )
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    })
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <ControlCenterContent />
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(await screen.findByText('0 installed')).toBeVisible()
    expect(await screen.findByText('50 B free · 50.0% used')).toBeVisible()
    expect(await screen.findByText('No recent system events')).toBeVisible()
    const theme = screen.getByRole('button', { name: /Theme/ })
    theme.focus()
    fail = true
    await act(async () => {
      await client.refetchQueries()
    })
    expect(await screen.findByText('Unknown')).toBeVisible()
    expect(await screen.findByText('Last known: fixture-host')).toBeVisible()
    expect(await screen.findByText('Last known: 0 installed')).toBeVisible()
    expect(await screen.findByText('Last known: 50 B free · 50.0% used')).toBeVisible()
    expect(
      await screen.findByText('Notifications unavailable. Last known: no recent system events.'),
    ).toBeVisible()
    expect(screen.queryByText('0 installed')).not.toBeInTheDocument()
    expect(screen.queryByText('No recent system events')).not.toBeInTheDocument()
    expect(theme).toHaveFocus()
    fail = false
    await act(async () => {
      await client.refetchQueries()
    })
    expect(await screen.findByText('Responding')).toBeVisible()
    expect(await screen.findByText('0 installed')).toBeVisible()
    expect(theme).toHaveFocus()
    client.clear()
  })
})

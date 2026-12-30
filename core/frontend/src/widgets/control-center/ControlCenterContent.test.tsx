import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { jsonResponse } from '@/shared/test/render'

import { ControlCenterContent } from './ControlCenterContent'

vi.mock('@/shared/config/theme', () => ({
  useTheme: () => ({ resolvedMode: 'light', setMode: vi.fn() }),
}))
afterEach(() => vi.unstubAllGlobals())

function renderCenter(
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } }),
) {
  client.setQueryData(['session'], { id: 'alpha', role: 'user' })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ControlCenterContent />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const disk = {
  mount_point: '/',
  filesystem: 'ext4',
  total_bytes: 100,
  used_bytes: 50,
  available_bytes: 50,
  usage_percent: 50,
}

function fixture(path: string, filesystems = [disk]) {
  if (path.endsWith('/session')) return { id: 'alpha', role: 'user' }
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
    renderCenter()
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
    renderCenter()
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
    renderCenter()
    expect(await screen.findByText('System storage not reported')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Retry system storage' })).toBeVisible()
  })

  it('labels cached values and zero as last known, then recovers without moving focus', async () => {
    let fail = false
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) =>
        fail && !String(input).endsWith('/session')
          ? unavailable()
          : jsonResponse(fixture(String(input))),
      ),
    )
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    })
    renderCenter(client)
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

describe('Notifications belong to this open session', () => {
  const event = {
    id: 1,
    appId: 'home',
    message: 'First account',
    createdAt: '2026-10-14T18:04:00Z',
  }
  function mount(read: (signal: AbortSignal) => Promise<Response>) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const fetch = vi.fn((path: string, options: RequestInit) =>
      path.endsWith('/notifications') ? read(options.signal!) : jsonResponse(fixture(path)),
    )
    vi.stubGlobal('fetch', fetch)
    const ui = renderCenter(client)
    return { client, ui, fetch }
  }
  it.each([
    { id: 'bravo', role: 'user' },
    { id: 'alpha', role: 'admin' },
  ])('drops the list and pending refresh on %o', async (actor) => {
    let release!: (response: Response) => void
    let pending!: AbortSignal
    const read = vi
      .fn()
      .mockImplementationOnce(() => jsonResponse({ notifications: [event] }))
      .mockImplementationOnce((signal: AbortSignal) => {
        pending = signal
        return new Promise<Response>((done) => {
          release = done
        })
      })
      .mockImplementationOnce(() =>
        jsonResponse({ notifications: [{ ...event, message: 'Second account' }] }),
      )
    const { client, fetch } = mount(read)
    expect(await screen.findByText(event.message)).toBeVisible()
    await act(async () => {
      screen.getByRole('button', { name: 'Refresh notifications' }).click()
    })
    await screen.findByText('Loading notifications…')
    expect(screen.queryByText(event.message)).toBeNull()
    await act(async () => {
      client.setQueryData(['session'], actor)
    })
    await screen.findByText('Session unconfirmed.')
    expect(pending.aborted).toBe(true)
    await act(async () => release(await jsonResponse({ notifications: [event] })))
    expect(screen.queryByText(event.message)).toBeNull()
    expect(screen.queryByText('Second account')).toBeNull()
    expect(read).toHaveBeenCalledTimes(2)
    expect(
      fetch.mock.calls
        .filter(([url]) => url.endsWith('/notifications'))
        .every(([, init]) => init.cache === 'no-store' && !init.body && !init.method),
    ).toBe(true)
  })
  it('does not expose a list after sign-out or an invalid subject', async () => {
    const read = vi.fn(() => jsonResponse({ notifications: [event] }))
    const { client } = mount(read)
    await screen.findByText(event.message)
    await act(async () => {
      client.setQueryData(['session'], { id: '', role: 'user' })
    })
    await screen.findByText('Session unconfirmed.')
    expect(screen.queryByText(event.message)).toBeNull()
    expect(read).toHaveBeenCalledTimes(1)
  })
  it.each([401, 403, 503])('removes all prior messages after %i', async (status) => {
    const read = vi
      .fn()
      .mockImplementationOnce(() => jsonResponse({ notifications: [event] }))
      .mockImplementationOnce(() => jsonResponse({ error: { message: 'private' } }, status))
    const { client } = mount(read)
    await screen.findByText(event.message)
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['platform', 'notifications'] })
    })
    await screen.findByText('Notifications unavailable.')
    expect(screen.queryByText(event.message)).toBeNull()
    expect(screen.queryByText('private')).toBeNull()
    expect(read).toHaveBeenCalledTimes(2)
  })
})

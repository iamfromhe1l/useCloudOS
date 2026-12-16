import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { jsonResponse, renderPage } from '@/shared/test/render'

import { DashboardPage } from './DashboardPage'

afterEach(() => vi.unstubAllGlobals())

function dashboardFetch(
  registryAvailable = true,
  data?: { total_bytes: number; available_bytes: number; used_bytes?: number },
) {
  return vi.fn((input: RequestInfo | URL) => {
    const path = String(input)
    if (path.endsWith('/system/info')) {
      return jsonResponse({
        hostname: 'usecloud-dev',
        os: { name: 'Debian GNU/Linux', version: '13' },
        kernel: { release: '6.12', architecture: 'aarch64' },
        uptime_seconds: 13_320,
      })
    }
    if (path.endsWith('/system/resources')) {
      return jsonResponse({
        cpu: { logical_cores: 4, usage_percent: 12.4 },
        memory: {
          total_bytes: 8 * 1024 ** 3,
          available_bytes: 5 * 1024 ** 3,
          used_bytes: 3 * 1024 ** 3,
          usage_percent: 37.5,
        },
      })
    }
    if (path.endsWith('/storage/filesystems')) {
      return jsonResponse({
        filesystems: [
          ...(data
            ? [
                {
                  mount_point: '/data',
                  filesystem: 'ext4',
                  used_bytes: 0,
                  usage_percent: 0,
                  ...data,
                },
              ]
            : []),
          {
            mount_point: '/',
            filesystem: 'ext4',
            total_bytes: 64 * 1024 ** 3,
            used_bytes: 18 * 1024 ** 3,
            available_bytes: 46 * 1024 ** 3,
            usage_percent: 28,
          },
        ],
      })
    }
    if (path.endsWith('/apps'))
      return registryAvailable
        ? jsonResponse({ applications: [], systemApplications: [] })
        : jsonResponse({ error: { message: 'unavailable' } }, 503)
    throw new Error(`Unexpected request: ${path}`)
  })
}

describe('DashboardPage', () => {
  it('distinguishes pending requests from empty or unavailable data', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    )
    renderPage(<DashboardPage />)

    expect(screen.getByText('Checking server…')).toBeVisible()
    expect(screen.getByText('Checking storage…')).toBeVisible()
    expect(screen.getByText('Loading apps…')).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Explore the Store' })).not.toBeInTheDocument()
  })

  it('renders real API data from independent queries', async () => {
    vi.stubGlobal('fetch', dashboardFetch())
    renderPage(<DashboardPage />)

    expect(await screen.findByText('Server responding')).toBeVisible()
    expect(await screen.findByText('Data space unknown')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Explore the Store' })).toBeVisible()
    expect(screen.getByText('Files is not installed.')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Find Files in Store' })).toHaveAttribute(
      'href',
      '/store',
    )
    await userEvent.click(screen.getByText('Technical details'))
    expect((await screen.findAllByText('usecloud-dev')).length).toBeGreaterThan(0)
    expect(screen.getByText('Debian GNU/Linux 13')).toBeInTheDocument()
    expect(screen.getByText('12.4%')).toBeInTheDocument()
    expect(screen.getByText('ready to open · 0 installed')).toBeInTheDocument()
  })

  it.each([
    { total_bytes: 10, available_bytes: -1 },
    { total_bytes: 0, available_bytes: 0 },
    { total_bytes: 10, available_bytes: 11 },
  ])('does not display invalid data capacity %j', async (disk) => {
    vi.stubGlobal('fetch', dashboardFetch(true, disk))
    renderPage(<DashboardPage />)
    expect(await screen.findByText('Data space unknown')).toBeVisible()
  })

  it('reports actual used storage rather than assuming unavailable capacity is used', async () => {
    vi.stubGlobal(
      'fetch',
      dashboardFetch(true, { total_bytes: 100, available_bytes: 50, used_bytes: 25 }),
    )
    renderPage(<DashboardPage />)
    expect(await screen.findByText('50 B available')).toBeVisible()
    expect(await screen.findByText('Used space')).toBeVisible()
    expect(screen.getByText('25 B', { exact: true })).toBeVisible()
  })

  it('withholds cached capacity and server status on background errors and restores them after recovery', async () => {
    let fail = false
    const healthy = dashboardFetch(true, { total_bytes: 100, available_bytes: 50 })
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        if (fail && /system\/info$|storage\/filesystems$/.test(String(input))) {
          return jsonResponse({ error: { message: 'unavailable' } }, 503)
        }
        return healthy(input)
      }),
    )
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    })
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <DashboardPage />
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(await screen.findByText('50 B available')).toBeVisible()
    expect(await screen.findByText('Server responding')).toBeVisible()
    const store = screen.getByRole('link', { name: 'Explore the Store' })
    store.focus()
    fail = true
    await act(async () => {
      await client.refetchQueries({ queryKey: ['system', 'info'] })
      await client.refetchQueries({ queryKey: ['storage', 'filesystems'] })
    })
    expect(await screen.findByText('Server status unavailable')).toBeVisible()
    expect(await screen.findByText('Storage unavailable', { exact: true })).toBeVisible()
    expect(screen.queryByText('50 B available')).not.toBeInTheDocument()
    expect(store).toHaveFocus()
    fail = false
    await act(async () => {
      await client.refetchQueries({ queryKey: ['system', 'info'] })
      await client.refetchQueries({ queryKey: ['storage', 'filesystems'] })
    })
    expect(await screen.findByText('50 B available')).toBeVisible()
    expect(await screen.findByText('Server responding')).toBeVisible()
    expect(store).toHaveFocus()
    client.clear()
  })

  it('keeps system data visible when registry is unavailable', async () => {
    vi.stubGlobal('fetch', dashboardFetch(false))
    renderPage(<DashboardPage />)

    expect(await screen.findByText('Could not refresh your apps.')).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Explore the Store' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByText('Technical details'))
    expect(await screen.findByText('Application registry unavailable.')).toBeInTheDocument()
    expect(screen.getAllByText('usecloud-dev').length).toBeGreaterThan(0)
  })
})

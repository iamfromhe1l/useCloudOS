import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { jsonResponse, renderPage } from '@/shared/test/render'

import { StorageSettings } from './StorageSettings'

afterEach(() => vi.unstubAllGlobals())

const GB = 1024 ** 3
const root = {
  mount_point: '/',
  filesystem: 'ext4',
  total_bytes: 64 * GB,
  used_bytes: 18 * GB,
  available_bytes: 42 * GB,
  usage_percent: 28.1,
}
const data = {
  mount_point: '/data',
  filesystem: 'ext4',
  total_bytes: 128 * GB,
  used_bytes: 96 * GB,
  available_bytes: 30 * GB,
  usage_percent: 75,
}

describe('Storage overview', () => {
  it('shows separate reported values without adding mount capacities', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => jsonResponse({ filesystems: [root, data] })),
    )
    renderPage(<StorageSettings />)
    const system = within(await screen.findByRole('group', { name: 'System space (filesystem /)' }))
    const storage = within(screen.getByRole('group', { name: 'Data space (filesystem /data)' }))
    expect(system.getByRole('heading', { name: 'System space' })).toBeVisible()
    expect(system.getByText('Path / · ext4')).toBeVisible()
    expect(storage.getByRole('heading', { name: 'Data space' })).toBeVisible()
    expect(storage.getByText('Path /data · ext4')).toBeVisible()
    expect(screen.queryByText('Data space not reported')).not.toBeInTheDocument()
    for (const value of ['64 GB', '18 GB', '42 GB', '28.1%'])
      expect(system.getByText(value)).toBeInTheDocument()
    for (const value of ['128 GB', '96 GB', '30 GB', '75.0%'])
      expect(storage.getByText(value)).toBeInTheDocument()
    expect(system.getByRole('progressbar', { name: 'Space used at /' })).toHaveAttribute(
      'aria-valuenow',
      '28.1',
    )
    expect(screen.queryByText('192 GB')).not.toBeInTheDocument()
  })

  it('does not infer data space from system or unfamiliar locations', async () => {
    const other = { ...root, mount_point: '/another/location', filesystem: 'xfs' }
    vi.stubGlobal(
      'fetch',
      vi.fn(() => jsonResponse({ filesystems: [root, other] })),
    )
    renderPage(<StorageSettings />)
    expect(await screen.findByText('Data space not reported')).toBeVisible()
    expect(
      screen.queryByRole('group', { name: 'Data space (filesystem /data)' }),
    ).not.toBeInTheDocument()
    const extra = within(
      screen.getByRole('group', { name: 'Other space (filesystem /another/location)' }),
    )
    expect(extra.getByText('Path /another/location · xfs')).toBeVisible()
    expect(extra.getByText('42 GB')).toBeVisible()
  })

  it('distinguishes an empty reading from an unavailable reading and supports retry', async () => {
    let fail = true
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        fail
          ? jsonResponse({ error: { message: 'Unavailable' } }, 503)
          : jsonResponse({ filesystems: [] }),
      ),
    )
    renderPage(<StorageSettings />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Storage unavailable')
    expect(screen.queryByText('No filesystems reported')).not.toBeInTheDocument()
    fail = false
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('No filesystems reported')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('preserves last known values when refresh fails and replaces them on recovery', async () => {
    let fail = false
    let next = root
    const fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe('/api/v1/storage/filesystems')
      expect(init?.method ?? 'GET').toBe('GET')
      return fail
        ? jsonResponse({ error: { message: 'Unavailable' } }, 503)
        : jsonResponse({ filesystems: [next] })
    })
    vi.stubGlobal('fetch', fetch)
    renderPage(<StorageSettings />)
    expect(await screen.findByText('42 GB')).toBeInTheDocument()
    expect(screen.getByText('Data space not reported')).toBeVisible()
    fail = true
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Showing last known readings')
    expect(screen.getByText('42 GB')).toBeInTheDocument()
    expect(screen.queryByText('Data space not reported')).not.toBeInTheDocument()
    fail = false
    next = { ...root, available_bytes: 40 * GB, used_bytes: 20 * GB, usage_percent: 31.3 }
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('40 GB')).toBeInTheDocument()
    expect(screen.queryByText('42 GB')).not.toBeInTheDocument()
    expect(screen.getByText('Data space not reported')).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('does not show a percentage for zero capacity', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        jsonResponse({
          filesystems: [
            { ...root, total_bytes: 0, used_bytes: 0, available_bytes: 0, usage_percent: 0 },
          ],
        }),
      ),
    )
    renderPage(<StorageSettings />)
    expect(await screen.findByText('Not available')).toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })
})

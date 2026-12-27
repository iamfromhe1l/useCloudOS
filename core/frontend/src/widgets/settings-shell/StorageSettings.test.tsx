import { onlineManager } from '@tanstack/react-query'
import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { jsonResponse, renderPage } from '@/shared/test/render'

import { StorageSettings } from './StorageSettings'

afterEach(() => {
  onlineManager.setOnline(true)
  vi.unstubAllGlobals()
})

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
    expect(screen.getAllByRole('group').map((row) => row.getAttribute('aria-label'))).toEqual([
      'Data space (filesystem /data)',
      'System space (filesystem /)',
    ])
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
    expect(screen.queryByText('Data space not reported')).not.toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('reports missing data space only until a successful read returns /data', async () => {
    let readings = [root]
    vi.stubGlobal(
      'fetch',
      vi.fn(() => jsonResponse({ filesystems: readings })),
    )
    renderPage(<StorageSettings />)
    expect(await screen.findByText('Data space not reported')).toBeVisible()
    readings = [root, data]
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    expect(
      await screen.findByRole('group', { name: 'Data space (filesystem /data)' }),
    ).toBeVisible()
    expect(screen.queryByText('Data space not reported')).not.toBeInTheDocument()
  })

  it('explains a paused first read and resumes without duplicate reads or lost focus', async () => {
    onlineManager.setOnline(false)
    const fetch = vi.fn(() => jsonResponse({ filesystems: [root] }))
    vi.stubGlobal('fetch', fetch)
    renderPage(<StorageSettings />)
    expect(
      await screen.findByText(
        'Waiting for connection. Storage information is unavailable until the read resumes.',
      ),
    ).toBeVisible()
    const waiting = screen.getByRole('button', { name: 'Waiting…' })
    expect(waiting).toHaveAttribute('aria-disabled', 'true')
    expect(screen.queryByText('Reading storage…')).not.toBeInTheDocument()
    expect(screen.queryByText('Data space not reported')).not.toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    await userEvent.click(waiting)
    await userEvent.keyboard('{Enter}')
    expect(fetch).not.toHaveBeenCalled()
    act(() => onlineManager.setOnline(true))
    expect(await screen.findByText('42 GB')).toBeVisible()
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Refresh' })).toHaveFocus()
  })

  it('retains cached readings with an honest waiting indication and resumes', async () => {
    let readings = [root]
    const fetch = vi.fn(() => jsonResponse({ filesystems: readings }))
    vi.stubGlobal('fetch', fetch)
    renderPage(<StorageSettings />)
    expect(await screen.findByText('Data space not reported')).toBeVisible()
    act(() => onlineManager.setOnline(false))
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    expect(
      await screen.findByText(
        'Waiting for connection. Showing last known readings; current usage is unconfirmed.',
      ),
    ).toBeVisible()
    expect(screen.getByText('42 GB')).toBeVisible()
    expect(screen.queryByText('Data space not reported')).not.toBeInTheDocument()
    const waiting = screen.getByRole('button', { name: 'Waiting…' })
    expect(waiting).toHaveAttribute('aria-disabled', 'true')
    expect(waiting).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    expect(fetch).toHaveBeenCalledTimes(1)
    readings = [root, data]
    act(() => onlineManager.setOnline(true))
    expect(await screen.findByText('30 GB')).toBeVisible()
    expect(screen.queryByText('Data space not reported')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Refresh' })).toHaveFocus()
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('does not present cached empty readings as current while paused', async () => {
    const fetch = vi.fn(() => jsonResponse({ filesystems: [] }))
    vi.stubGlobal('fetch', fetch)
    renderPage(<StorageSettings />)
    expect(await screen.findByText('No filesystems reported')).toBeVisible()
    act(() => onlineManager.setOnline(false))
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
    expect(await screen.findByText('No filesystems in last reading')).toBeVisible()
    expect(screen.queryByText('No filesystems reported')).not.toBeInTheDocument()
    expect(screen.queryByText('Data space not reported')).not.toBeInTheDocument()
    act(() => onlineManager.setOnline(true))
    expect(await screen.findByText('No filesystems reported')).toBeVisible()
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

it('rejects ambiguous locations instead of assigning a transfer to the wrong reading', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => jsonResponse({ filesystems: [root, { ...data, mount_point: '/' }] })),
  )
  renderPage(<StorageSettings />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Storage unavailable')
  expect(screen.queryByRole('textbox')).toBeNull()
})

it('withholds a forecast only for the inconsistent location', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => jsonResponse({ filesystems: [root, { ...data, available_bytes: 100 * GB }] })),
  )
  renderPage(<StorageSettings />)
  const size = await screen.findByRole('textbox', { name: 'Transfer size (GB)' })
  await userEvent.type(size, '2')
  expect(screen.getByText(/Cannot estimate from this reading/)).toBeVisible()
  expect(screen.getByText(/40 GB would remain/)).toBeVisible()
  expect(screen.queryByText('100 GB')).toBeNull()
})

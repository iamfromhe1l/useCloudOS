import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { jsonResponse, renderPage } from '@/shared/test/render'

import { StorageInventory } from './StorageInventory'

const disk = { name: 'sda', kind: 'disk', mount: 'unknown' }
const inventory = { devices: [disk, { ...disk, name: 'sdb' }], partial: false, truncated: false }
const reading = {
  ...inventory,
  devices: [
    {
      ...disk,
      model: 'Read SSD',
      health: { status: 'passed', current_verdict: 'passed', observed_at: '2026-12-29T09:30:00Z' },
    },
  ],
}
afterEach(() => vi.unstubAllGlobals())
async function open(response: () => Promise<Response>) {
  const get = vi.fn((path: string, _options: RequestInit) =>
    path.endsWith('/devices') ? jsonResponse(inventory) : response(),
  )
  vi.stubGlobal('fetch', get)
  const user = userEvent.setup()
  const ui = renderPage(<StorageInventory adminId="admin" />)
  await user.click(screen.getByText('View devices'))
  const select = await screen.findByLabelText('Disk')
  await user.selectOptions(select, 'sda')
  expect(get).toHaveBeenCalledTimes(1)
  await user.click(screen.getByText('Check health'))
  expect(get.mock.calls[1]?.[0]).toBe('/api/v1/storage/devices/health?device=sda')
  expect(get.mock.calls[1]?.[1]).toMatchObject({
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'error',
  })
  return { user, ui, get, select }
}
it.each(['cancel', 'selection', 'refresh', 'close', 'session', 'offline'])(
  'discards a late observation on %s',
  async (change) => {
    let resolve!: (r: Response) => void
    const pending = new Promise<Response>((r) => {
      resolve = r
    })
    const { user, get, ui, select } = await open(() => pending)
    const signal = get.mock.calls[1]![1].signal
    if (change === 'cancel') await user.click(screen.getByText('Cancel check'))
    if (change === 'selection') await user.selectOptions(select, 'sdb')
    if (change === 'refresh') await user.click(screen.getByText('Refresh devices'))
    if (change === 'close') await user.click(screen.getByText('Hide devices'))
    if (change === 'session') ui.unmount()
    if (change === 'offline')
      act(() => {
        window.dispatchEvent(new Event('offline'))
        window.dispatchEvent(new Event('online'))
      })
    await waitFor(() => expect(signal?.aborted).toBe(true))
    await act(async () => resolve(await jsonResponse(reading)))
    expect(screen.queryByText('Current check passed')).toBeNull()
    expect(get.mock.calls.filter(([url]) => url.includes('/health'))).toHaveLength(1)
  },
)
it.each([400, 401, 403, 404, 503])(
  'drops prior observation on HTTP %i without replay',
  async (code) => {
    let initial = true
    const { user, get } = await open(() =>
      initial ? jsonResponse(reading) : jsonResponse({ error: { message: 'private' } }, code),
    )
    await screen.findByText('Current check passed')
    initial = false
    await user.click(screen.getByText('Check again'))
    await screen.findByText(
      /Device access denied|Refresh devices and select|Disk not found|Health unavailable/,
    )
    expect(screen.queryByText(/Read SSD · sda|Current check passed|private/)).toBeNull()
    if (code === 401 || code === 403) expect(screen.queryByText('Read SSD')).toBeNull()
    else expect(screen.getByRole('heading', { name: 'Read SSD' })).toBeVisible()
    expect(get).toHaveBeenCalledTimes(3)
  },
)
it('clears a successful result on inventory refresh even if the disk name stays the same', async () => {
  const { user, get } = await open(() => jsonResponse(reading))
  await screen.findByText('Current check passed')
  await user.click(screen.getByText('Refresh devices'))
  await screen.findByText('Check health')
  expect(screen.queryByText(/Read SSD|Current check passed/)).toBeNull()
  expect(get.mock.calls.filter(([url]) => url.includes('/health'))).toHaveLength(1)
})

it('clears a previous verdict when the next observation contradicts its topology', async () => {
  let response: unknown = reading
  const { user, get, ui } = await open(() => jsonResponse(response))
  await screen.findByText('Current check passed')
  response = {
    ...reading,
    devices: [...reading.devices, inventory.devices[1]],
    backing: { sda: ['sdb'], sdb: [] },
  }
  await user.click(screen.getByText('Check again'))
  await screen.findByText('Health unavailable')
  expect(screen.queryByText('Current check passed')).toBeNull()
  expect(ui.container.querySelector('time')).toBeNull()
  expect(get).toHaveBeenCalledTimes(3)
})

import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { jsonResponse, renderPage } from '@/shared/test/render'

import { StorageInventory } from './StorageInventory'
import { StorageSettings } from './StorageSettings'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('keeps capacity independent without a confirmed administrator', async () => {
  const get = vi.fn(() => jsonResponse({ filesystems: [] }))
  vi.stubGlobal('fetch', get)
  renderPage(<StorageSettings />)
  expect(await screen.findByText('No filesystems reported')).toBeVisible()
  expect(screen.queryByText('View devices')).toBeNull()
  expect(get).toHaveBeenCalledTimes(1)
})

const disk = { name: 'sda', kind: 'disk', mount: 'unknown' }
it.each([
  [disk, disk],
  [{ ...disk, size_bytes: -1 }],
  [{ ...disk, mount: 'healthy' }],
  Array(129).fill(disk),
])('rejects invalid inventory %#', async (...devices) => {
  vi.stubGlobal('fetch', () => jsonResponse({ devices, partial: false, truncated: false }))
  renderPage(<StorageInventory adminId="owner" />)
  await userEvent.click(screen.getByText('View devices'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Device inventory unavailable')
  expect(screen.queryByText('sda')).toBeNull()
})

it('does not reuse previously visible inventory after access is denied', async () => {
  const get = vi
    .fn()
    .mockImplementationOnce(() =>
      jsonResponse({ devices: [disk], partial: true, truncated: false }),
    )
    .mockImplementationOnce(() => jsonResponse({}, 403))
    .mockImplementation(() => jsonResponse({}, 503))
  vi.stubGlobal('fetch', get)
  renderPage(<StorageInventory adminId="owner" />)
  await userEvent.click(screen.getByText('View devices'))
  expect(await screen.findByText('Size unknown')).toBeVisible()
  await userEvent.click(screen.getByText('Refresh devices'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Device access denied')
  expect(screen.queryByText('sda')).toBeNull()
  await userEvent.click(screen.getByText('Retry devices'))
  expect(screen.queryByText('sda')).toBeNull()
})

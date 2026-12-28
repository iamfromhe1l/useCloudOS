import { screen, waitFor } from '@testing-library/react'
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

it.each([401, 403])('does not reuse inventory after %i null and a failed retry', async (status) => {
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  const get = vi
    .fn()
    .mockImplementationOnce(() =>
      jsonResponse({ devices: [disk], partial: true, truncated: false }),
    )
    .mockImplementationOnce(() => jsonResponse(null, status))
    .mockImplementation(async () => {
      await pending
      return jsonResponse({}, 503)
    })
  vi.stubGlobal('fetch', get)
  renderPage(<StorageInventory adminId="owner" />)
  await userEvent.click(screen.getByText('View devices'))
  expect(await screen.findByText('Size unknown')).toBeVisible()
  await userEvent.click(screen.getByText('Refresh devices'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Device access denied')
  expect(screen.queryByText('sda')).toBeNull()
  await userEvent.click(screen.getByText('Retry devices'))
  expect(await screen.findByText('Reading devices…')).toBeVisible()
  expect(screen.queryByText('sda')).toBeNull()
  release()
  await waitFor(() => expect(screen.queryByText('Reading devices…')).toBeNull())
  expect(screen.getByRole('alert')).toHaveTextContent('Device access denied')
  expect(screen.queryByText('Last known')).toBeNull()
  expect(get).toHaveBeenCalledTimes(3)
  expect(screen.queryByText('sda')).toBeNull()
})

it('cancels the opt-in sample on close and ignores a late result after reopening', async () => {
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  let signal: AbortSignal | undefined
  const get = vi.fn(async (path: string, init: RequestInit) => {
    if (path.endsWith('/activity')) {
      signal = init.signal ?? undefined
      await pending
      return jsonResponse({ devices: [{ name: 'old', rate: null }] })
    }
    return jsonResponse({ devices: [disk], partial: false, truncated: false })
  })
  vi.stubGlobal('fetch', get)
  renderPage(<StorageInventory adminId="owner" />)
  await userEvent.click(screen.getByText('View devices'))
  await userEvent.click(await screen.findByText('Measure activity'))
  expect(signal?.aborted).toBe(false)
  await userEvent.click(screen.getByText('Hide devices'))
  expect(signal?.aborted).toBe(true)
  await userEvent.click(screen.getByText('View devices'))
  release()
  expect(await screen.findByText('Measure activity')).toBeVisible()
  expect(screen.queryByText('old')).toBeNull()
  expect(get).toHaveBeenCalledTimes(3)
})

/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { HostContext } from '@usecloud/app-sdk'
import { AppContextProvider } from '@usecloud/app-sdk/react'
import { afterEach, expect, it, vi } from 'vitest'

import { Destination } from './Destination'
const grants = ['storage.shared.read', 'background.run']
const choose = vi.fn()
const browsing = vi.fn()
function panel(permissions = grants, locked = false) {
  return (
    <AppContextProvider context={{ permissions } as HostContext}>
      <Destination locked={locked} choose={choose} browsing={browsing} />
    </AppContextProvider>
  )
}
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})
it.each(['cancel', 'unmount', 'access', 'block'])('discards a late reply on %s', async (reason) => {
  let finish!: (response: Response) => void
  const fetch = vi.fn(
    (_: string, _init: RequestInit) =>
      new Promise<Response>((done) => {
        finish = done
      }),
  )
  vi.stubGlobal('fetch', (url: string, init: RequestInit) =>
    url === '/api/v1/session'
      ? Promise.resolve(Response.json({ id: 'fixture', role: 'admin' }))
      : fetch(url, init),
  )
  const { rerender, unmount } = render(panel())
  expect(fetch).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Browse Shared'))
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
  if (reason === 'cancel') fireEvent.click(screen.getByText('Cancel browsing'))
  else if (reason === 'unmount') unmount()
  else rerender(panel(reason === 'access' ? [] : grants, reason === 'block'))
  expect(fetch.mock.calls[0]![1].signal?.aborted).toBe(true)
  await act(async () =>
    finish(
      Response.json({
        entries: [{ name: 'Private', path: 'Private', kind: 'directory' }],
        offset: 0,
        total: 1,
        limit: 100,
      }),
    ),
  )
  if (reason !== 'unmount') rerender(panel())
  expect(screen.queryByText('Private')).toBeNull()
  expect(screen.queryByText('Use Shared root')).toBeNull()
  expect(choose).not.toHaveBeenCalled()
  expect(fetch).toHaveBeenCalledTimes(1)
})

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

it.each([
  [1, 401, 'owner', 'admin'],
  [1, 200, '', 'admin'],
  [2, 200, 'other', 'admin'],
  [2, 200, 'owner', 'member'],
  [2, 403, 'owner', 'admin'],
  [3, 200, 'other', 'admin'],
  [3, 200, 'owner', 'member'],
  [3, 401, 'owner', 'admin'],
] as const)(
  'rejects a changed or lost session at check %i (%i, %s, %s)',
  async (at, status, id, role) => {
    const calls: string[] = []
    let checks = 0
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push(url.split('?')[0]!)
      expect(init).toMatchObject({
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
      })
      if (url === '/api/v1/session')
        return ++checks === at
          ? Response.json({ id, role }, { status })
          : Response.json({ id: 'owner', role: 'admin' })
      return Response.json({
        entries: [{ name: 'Private', path: 'Private', kind: 'directory' }],
        limit: 100,
        offset: 0,
        total: 1,
      })
    })
    render(panel())
    fireEvent.click(screen.getByText('Browse Shared'))
    if (at === 3) fireEvent.click(await screen.findByText('Use Shared root'))
    await screen.findByRole('alert')
    expect(screen.queryByText('Private')).toBeNull()
    expect(screen.queryByText('Use Shared root')).toBeNull()
    expect(choose).not.toHaveBeenCalled()
    expect(checks).toBe(at)
    expect(calls.filter((p) => p !== '/api/v1/session')).toEqual(
      at === 1 ? [] : ['/api/apps/files/entries'],
    )
  },
)

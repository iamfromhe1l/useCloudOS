/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { HostContext } from '@usecloud/app-sdk'
import { AppContextProvider } from '@usecloud/app-sdk/react'
import { afterEach, expect, it, vi } from 'vitest'

import { checkFolder, previewRoute } from './folderPlan'
import { SnapshotFolder } from './SnapshotFolder'

const identity = {
  plan: 'default',
  source: 'docs',
  snapshot: 'first',
  revision: 'a'.repeat(64),
  folder: 'Photos/2025',
  after: '',
}
const grants = ['background.run', 'storage.shared.read']
const panel = (permissions = grants, point = identity) => (
  <AppContextProvider context={{ permissions } as HostContext}>
    <SnapshotFolder identity={point} folder={point.folder} busy={false} up={() => {}} />
  </AppContextProvider>
)
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
const button = (name: string) => screen.getByRole('button', { name })
async function select() {
  fireEvent.click(button('Preview restore'))
  fireEvent.click(button('Browse Shared'))
  fireEvent.click(await screen.findByRole('button', { name: 'Use Shared root' }))
  await screen.findByText('Shared/')
}
function fixture() {
  const fetch = vi.fn(async (url: string) =>
    Response.json(
      url === '/api/v1/session'
        ? { id: 'fixture', role: 'admin' }
        : { entries: [], total: 0, offset: 0, limit: 100 },
    ),
  )
  vi.stubGlobal('fetch', fetch)
  return fetch
}
const { plan, source, snapshot, folder, revision } = identity
const report = {
  plan,
  source,
  snapshot,
  folder,
  revision,
  target: '2025',
  complete: true,
  files: 0,
  directories: 1,
  bytes: 0,
}
const ok = (data: unknown) => Response.json(data, { headers: { 'Cache-Control': 'no-store' } })
it('keeps TAR and does not offer checks outside eligible folders', () => {
  const fetch = fixture()
  const view = render(panel(grants, { ...identity, plan: 'invalid' }))
  expect(button('Download this folder')).toBeTruthy()
  expect(screen.queryByText('Preview restore')).toBeNull()
  view.rerender(panel(['background.run']))
  expect(screen.queryByText('Preview restore')).toBeNull()
  expect(fetch).not.toHaveBeenCalled()
})
it.each(['cancel', 'close', 'revision', 'permission'])(
  'discards late check on %s',
  async (reason) => {
    const fetch = fixture()
    const view = render(panel())
    expect(fetch).not.toHaveBeenCalled()
    await select()
    let finish!: (res: Response) => void
    const read = vi.fn(
      (_url: string, _init: RequestInit) =>
        new Promise<Response>((resolve) => {
          finish = resolve
        }),
    )
    vi.stubGlobal('fetch', read)
    fireEvent.click(button('Check folder'))
    expect(read).toHaveBeenCalledTimes(1)
    const [url, init] = read.mock.calls[0]!
    const params = new URL(url, 'http://fixture').searchParams
    expect(params.size).toBe(9)
    expect(Object.fromEntries(params)).toEqual({
      plan,
      source,
      snapshot,
      folder,
      revision,
      target: '2025',
      folderPlan: '1',
      file: '.',
      pick: '.',
    })
    expect(init).toMatchObject({
      cache: 'no-store',
      redirect: 'error',
      headers: { Accept: 'application/json' },
    })
    expect(init.body).toBeUndefined()
    if (reason === 'cancel') fireEvent.click(button('Cancel check'))
    if (reason === 'close') {
      fireEvent.click(button('Close preview'))
      expect(document.activeElement).toBe(button('Preview restore'))
    }
    if (reason === 'revision')
      view.rerender(panel(grants, { ...identity, revision: 'b'.repeat(64) }))
    if (reason === 'permission') view.rerender(panel([]))
    expect(init.signal?.aborted).toBe(true)
    await act(async () => finish(ok(report)))
    expect(screen.queryByText(/Name was free/)).toBeNull()
    expect(read).toHaveBeenCalledTimes(1)
  },
)
it.each([401, 403, 409, 413, 422, 503, 504])('drops totals on %s without retry', async (code) => {
  const fetch = fixture()
  render(panel())
  await select()
  fetch
    .mockClear()
    .mockResolvedValueOnce(ok(report))
    .mockResolvedValueOnce(new Response(null, { status: code }))
  fireEvent.click(button('Check folder'))
  await screen.findByText(/Name was free/)
  fireEvent.click(button('Check folder'))
  await screen.findByText(/Access denied|Check blocked|exceeds|Cannot verify|unavailable|timed out/)
  expect(screen.queryByText(/Name was free/)).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(2)
})
it.each([
  { files: 256 },
  { files: 1.1 },
  { directories: 0 },
  { bytes: 1 },
  { files: 1, bytes: 8388609 },
  { complete: false },
  { folder: 'other' },
  { revision: 'b'.repeat(64) },
  { target: 'other' },
  { extra: 1 },
])('rejects invalid report %j', async (delta) => {
  fixture().mockResolvedValueOnce(ok({ ...report, ...delta }))
  await expect(checkFolder(identity, '2025', new AbortController().signal)).rejects.toThrow()
})
it('accepts inclusive limits and cancels a legacy TAR without reading it', async () => {
  const cancel = vi.fn()
  const fetch = fixture()
    .mockResolvedValueOnce(ok({ ...report, files: 255, bytes: 8388608 }))
    .mockResolvedValueOnce(
      new Response(new ReadableStream({ cancel }), {
        headers: { 'Content-Type': 'application/x-tar', 'Cache-Control': 'no-store' },
      }),
    )
  const read = () => checkFolder(identity, '2025', new AbortController().signal)
  expect(await read()).toEqual({ files: 255, directories: 1, bytes: 8388608 })
  await expect(read()).rejects.toThrow()
  expect(cancel).toHaveBeenCalledOnce()
  expect(fetch).toHaveBeenCalledTimes(2)
})
it('bounds the encoded query and rejects hidden or noncanonical targets', () => {
  const path = Array(12).fill('я'.repeat(110)).join('/')
  const remaining = 8192 - previewRoute(identity, path)!.split('?')[1]!.length
  const full = path + '/' + 'x'.repeat(remaining - 3)
  expect(previewRoute(identity, full)?.split('?')[1]).toHaveLength(8192)
  for (const name of [
    full + 'x',
    '.hidden',
    'top/.child',
    '../escape',
    'e\u0301',
    Array(64).fill('a').join('/'),
  ])
    expect(previewRoute(identity, name)).toBeUndefined()
})

it.each([true, false])(
  'returns focus on denial only if the check still owns it (%s)',
  async (moved) => {
    const fetch = fixture()
    render(panel())
    await select()
    let finish!: (response: Response) => void
    fetch.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    const action = button('Check folder')
    action.focus()
    fireEvent.click(action)
    if (moved) button('Close preview').focus()
    await act(async () => finish(new Response(null, { status: 403 })))
    expect(document.activeElement).toBe(button(moved ? 'Close preview' : 'Preview restore'))
    expect(screen.queryByText('Shared/')).toBeNull()
  },
)

it('discards checked counts on edit without checking the new name', async () => {
  const fetch = fixture()
  render(panel())
  await select()
  fetch.mockClear().mockResolvedValueOnce(ok(report))
  fireEvent.click(button('Check folder'))
  await screen.findByText(/Name was free/)
  fireEvent.change(screen.getByLabelText('New folder name'), { target: { value: 'different' } })
  expect(screen.queryByText(/Name was free/)).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(1)
})
it.each([
  Response.json(report),
  new Response(JSON.stringify(report).padEnd(65537), {
    headers: { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' },
  }),
])('rejects missing no-store or oversized reports', async (response) => {
  fixture().mockResolvedValueOnce(response)
  await expect(checkFolder(identity, '2025', new AbortController().signal)).rejects.toThrow()
})

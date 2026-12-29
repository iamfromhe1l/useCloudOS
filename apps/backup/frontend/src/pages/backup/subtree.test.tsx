/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { HostContext } from '@usecloud/app-sdk'
import { AppContextProvider } from '@usecloud/app-sdk/react'
import { afterEach, expect, it, vi } from 'vitest'

import { SnapshotFolder } from './SnapshotFolder'

const id = {
  plan: 'docs',
  snapshot: 'point',
  source: 'My Documents',
  folder: 'Photos/2025',
  after: '',
  revision: 'a'.repeat(64),
}
const grants = ['storage.shared.read', 'background.run']
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
function view(identity = id, permissions = grants) {
  return (
    <AppContextProvider context={{ permissions } as HostContext}>
      <SnapshotFolder identity={identity} folder={identity.folder} up={() => {}} busy={false} />
    </AppContextProvider>
  )
}
it.each([...Object.keys(id), 'read', 'run'])('aborts on changed %s', async (key) => {
  let release!: (r: Response) => void
  const fetch = vi.fn(
    (_url: string, _opts: RequestInit) =>
      new Promise<Response>((done) => {
        release = done
      }),
  )
  vi.stubGlobal('fetch', fetch)
  const ui = render(view())
  expect(fetch).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Download this folder' }))
  expect(fetch.mock.calls[0]![0]).toContain(
    'file=.&pick=.&subtree=Photos%2F2025&source=My+Documents',
  )
  const revoked = key === 'read' || key === 'run'
  ui.rerender(
    revoked
      ? view(
          id,
          grants.filter((g) => !g.endsWith(key)),
        )
      : view({ ...id, [key]: 'new' }),
  )
  expect(fetch.mock.calls[0]![1].signal?.aborted).toBe(true)
  if (revoked) expect(screen.queryByText('Download this folder')).toBeNull()
  await act(async () => release(new Response(null, { status: 403 })))
  expect(screen.queryByText('Access denied.')).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(1)
})

// One empty directory (mode 0700), then two end blocks. No parent entry.
function emptyDirectory() {
  const tar = Buffer.alloc(1536)
  tar.write('Photos/2025/')
  tar.write('0000700\0' + '0000000\0'.repeat(2) + '00000000000\0'.repeat(2), 100)
  tar.fill(32, 148, 156)
  tar.write('5', 156)
  tar.write('ustar\x0000', 257)
  tar.write('0000000\0'.repeat(2), 329)
  const sum = tar.reduce((n, b) => n + b, 0)
  tar.write(sum.toString(8).padStart(6, '0') + '\0 ', 148)
  return tar
}

const canonical = emptyDirectory()
async function attempt(status = 200, headers: Record<string, string> = {}, body = canonical) {
  const fetch = vi.fn(
    async () =>
      new Response(body, {
        status,
        headers: {
          'Content-Length': String(canonical.length),
          'Content-Disposition': 'attachment; filename=snapshot-folder.tar',
          'Content-Type': 'application/x-tar',
          ...headers,
        },
      }),
  )
  const save = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const create = vi.fn(() => 'blob:fixture')
  vi.stubGlobal('URL', { createObjectURL: create, revokeObjectURL: vi.fn() })
  vi.stubGlobal('fetch', fetch)
  render(view())
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Download this folder' }))
  })
  expect(fetch).toHaveBeenCalledTimes(1)
  return { save, create }
}
it('hands the canonical empty folder to the browser once', async () => {
  const { save, create } = await attempt()
  expect(create).toHaveBeenCalledOnce()
  expect(save).toHaveBeenCalledOnce()
  expect(save.mock.contexts[0]?.download).toBe('snapshot-folder.tar')
})
const invalid = 'Folder archive could not be verified.'
it.each([
  [403, {}, 'Access denied.'],
  [409, {}, 'Snapshot changed or busy. Check the selected date.'],
  [206, {}, 'Folder download unavailable.'],
  [200, { 'Content-Length': '0' }, invalid],
  [200, { 'Content-Length': '01536' }, invalid],
  [200, { 'Content-Length': '9437696' }, invalid],
  [200, { 'Content-Length': '2048' }, invalid],
  [200, { 'Content-Disposition': 'attachment; filename=snapshot.tar' }, invalid],
  [200, { 'Content-Type': 'application/json' }, invalid],
] as const)('rejects HTTP %s with %j and the same valid TAR', async (status, headers, message) => {
  const { save, create } = await attempt(status, headers)
  expect(screen.getByRole('status').textContent).toBe(message)
  expect(create).not.toHaveBeenCalled()
  expect(save).not.toHaveBeenCalled()
})
it('rejects invalid TAR framing with otherwise valid headers', async () => {
  const { save, create } = await attempt(200, {}, Buffer.alloc(canonical.length))
  expect(screen.getByRole('status').textContent).toBe(invalid)
  expect(create).not.toHaveBeenCalled()
  expect(save).not.toHaveBeenCalled()
})

/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { HostContext } from '@usecloud/app-sdk'
import { AppContextProvider } from '@usecloud/app-sdk/react'
import { afterEach, expect, it, vi } from 'vitest'

import { SnapshotFolder } from './SnapshotFolder'
import { readFolder } from './subtree'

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
it.each([
  [403, '1536'],
  [409, '1536'],
  [206, '1536'],
  [200, '0'],
  [200, '01536'],
  [200, '9437696'],
  [200, '2048'],
  [200, '1536', 'snapshot.tar'],
  [200, '1536', 'snapshot-folder.tar', 'application/json'],
  [200, '1536'],
] as const)(
  'rejects %s length %s invalid or incomplete body',
  async (status, length, filename = 'snapshot-folder.tar', type = 'application/x-tar') => {
    const fetch = vi.fn(
      async () =>
        new Response(new Uint8Array(1536), {
          status,
          headers: {
            'Content-Length': length,
            'Content-Disposition': 'attachment; filename=' + filename,
            'Content-Type': type,
          },
        }),
    )
    vi.stubGlobal('fetch', fetch)
    await expect(readFolder(id, new AbortController().signal)).rejects.toThrow()
    expect(fetch).toHaveBeenCalledTimes(1)
  },
)

/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { HostContext } from '@usecloud/app-sdk'
import { AppContextProvider } from '@usecloud/app-sdk/react'
import { afterEach, expect, it, vi } from 'vitest'

import { FolderPreview, type PreviewCheck } from './FolderPreview'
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
const panel = (check?: PreviewCheck, permissions = grants, point = identity) => (
  <AppContextProvider context={{ permissions } as HostContext}>
    <SnapshotFolder
      identity={point}
      folder={point.folder}
      busy={false}
      up={() => {}}
      preview={
        check ? (selected) => <FolderPreview identity={selected} check={check} /> : undefined
      }
    />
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
it('leaves TAR alone when no model is supplied', () => {
  const fetch = fixture()
  render(panel())
  expect(button('Download this folder')).toBeTruthy()
  expect(screen.queryByText('Preview restore')).toBeNull()
  expect(fetch).not.toHaveBeenCalled()
})
it.each(['cancel', 'close', 'revision', 'permission'])(
  'ignores a late check on %s',
  async (reason) => {
    const fetch = fixture()
    let finish!: (value: 'checked') => void
    const check = vi.fn<PreviewCheck>(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    const view = render(panel(check))
    expect(fetch).not.toHaveBeenCalled()
    await select()
    expect(check).not.toHaveBeenCalled()
    fetch.mockClear()
    fireEvent.click(button('Check folder'))
    expect(check).toHaveBeenCalledWith(identity, '/', expect.any(AbortSignal))
    if (reason === 'cancel') fireEvent.click(button('Cancel check'))
    if (reason === 'close') {
      fireEvent.click(button('Close preview'))
      expect(document.activeElement).toBe(button('Preview restore'))
    }
    if (reason === 'revision')
      view.rerender(panel(check, grants, { ...identity, revision: 'b'.repeat(64) }))
    if (reason === 'permission') view.rerender(panel(check, []))
    expect(check.mock.calls[0]?.[2].aborted).toBe(true)
    await act(async () => finish('checked'))
    expect(screen.queryByText(/Check complete/)).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  },
)
it.each([
  ['conflict', 'Name conflict'],
  ['stale', 'Snapshot changed'],
  ['unavailable', 'Cannot check'],
  ['checked', 'Check complete'],
] as const)('reports %s without writing', async (result, text) => {
  fixture()
  render(panel(async () => result))
  await select()
  fireEvent.click(button('Check folder'))
  await screen.findByText(new RegExp(text))
  expect(button('Check folder').getAttribute('aria-disabled')).toBe(String(result === 'stale'))
})

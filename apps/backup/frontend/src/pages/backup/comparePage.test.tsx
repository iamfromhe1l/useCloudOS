/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { HostContext } from '@usecloud/app-sdk'
import { AppContextProvider } from '@usecloud/app-sdk/react'
import { afterEach, expect, it, vi } from 'vitest'

import { comparePage, decodeComparison, eligiblePage } from './comparePage'
import { useSnapshotComparison } from './SnapshotComparison'

const identity = {
  plan: 'plan',
  snapshot: 'snap',
  source: 'My Docs',
  revision: 'a'.repeat(64),
  folder: 'Scans',
  after: 'cursor',
}
const entries = [
  { name: 'Folder', directory: true, size: 0 },
  { name: 'scan', directory: false, size: 2 },
  { name: 'empty', directory: false, size: 0 },
]
const page = { identity, entries, next: 'another' }
const files = [
  { name: 'scan', status: 'size_changed', currentSize: 3 },
  { name: 'empty', status: 'same_size', currentSize: 0 },
]
const comparison = { ...identity, files }
const result = { entries, comparison, next: page.next }
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it.each(['missing', 'unknown', 'type_changed'])(
  'preserves %s exactly without an invented size',
  (status) => {
    const decoded = decodeComparison(
      { ...result, comparison: { ...identity, files: [{ name: 'scan', status }, files[1]] } },
      page,
    )
    expect(decoded.get('scan')).toEqual({ status })
    expect(decoded.get('empty')).toEqual({ status: 'same_size', currentSize: 0 })
  },
)
it.each(Object.keys(identity))('rejects a different %s', (key) => {
  expect(() =>
    decodeComparison({ ...result, comparison: { ...comparison, [key]: 'changed' } }, page),
  ).toThrow()
})
it.each(
  [
    [],
    [files[0]],
    [files[0], files[0]],
    [files[0], files[1], files[1]],
    [{ name: 'Folder', status: 'missing' }, files[1]],
    [{ name: 'scan', status: 'unknown', currentSize: 0 }, files[1]],
    [{ name: 'scan', status: 'new' }, files[1]],
    [{ ...files[0], currentSize: 2 }, files[1]],
    [{ ...files[0], currentSize: -1 }, files[1]],
    [{ ...files[0], currentSize: 1.1 }, files[1]],
    [{ ...files[0], currentSize: 2 ** 53 }, files[1]],
    [files[0], { ...files[1], currentSize: 9 }],
  ].map((rows) => ({ rows })),
)('rejects incomplete or inconsistent rows %#', ({ rows }) => {
  expect(() =>
    decodeComparison({ ...result, comparison: { ...identity, files: rows } }, page),
  ).toThrow()
})
it('rejects stale page order, cursor, size, malformed paths and legacy responses', () => {
  for (const delta of [
    { entries: [...entries].reverse() },
    { next: undefined },
    { entries: [entries[0], entries[1], { ...entries[2], size: 1 }] },
  ])
    expect(() => decodeComparison({ ...result, ...delta }, page)).toThrow()
  expect(() => decodeComparison({ entries, next: page.next }, page)).toThrow(/does not support/)
  for (const source of ['', '/', '..', 'a/../b'])
    expect(eligiblePage({ ...page, identity: { ...identity, source } })).toBe(false)
  expect(
    eligiblePage({
      ...page,
      entries: Array.from({ length: 101 }, (_, i) => ({
        name: String(i),
        directory: false,
        size: 1,
      })),
    }),
  ).toBe(false)
})
it.each([400, 401, 403, 408, 409, 422, 504])(
  'does not retry or expose server text after %i',
  async (status) => {
    const request = vi.fn(async () => new Response('sensitive', { status }))
    vi.stubGlobal('fetch', request)
    await expect(comparePage(page, new AbortController().signal)).rejects.toThrow(
      /^(?!.*sensitive).+/,
    )
    expect(request).toHaveBeenCalledTimes(1)
  },
)

const selection = new Map<string, number>()
function Probe({ id }: { id: typeof identity }) {
  const { controls, rows, content } = useSnapshotComparison({ ...page, identity: id }, selection)
  return (
    <>
      {controls}
      {content?.(entries[2]!)}
      <span>{rows?.get('scan')?.status}</span>
    </>
  )
}
const grants = ['storage.shared.read', 'background.run']
function view(id = identity, permissions = grants) {
  return (
    <AppContextProvider context={{ permissions } as HostContext}>
      <Probe id={id} />
    </AppContextProvider>
  )
}
it.each([...Object.keys(identity), 'read', 'run'])(
  'drops late response on change of %s',
  async (key) => {
    let finish!: (response: Response) => void
    const request = vi.fn(
      (_route: string, _options: RequestInit) =>
        new Promise<Response>((done) => {
          finish = done
        }),
    )
    vi.stubGlobal('fetch', request)
    const ui = render(view())
    expect(request).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button'))
    const signal = request.mock.calls[0]![1].signal
    const revoked = key === 'read' || key === 'run'
    ui.rerender(
      revoked
        ? view(identity, [key === 'read' ? 'background.run' : 'storage.shared.read'])
        : view({ ...identity, [key]: key === 'revision' ? 'b'.repeat(64) : 'changed' }),
    )
    expect(signal?.aborted).toBe(true)
    if (revoked) expect(screen.queryByRole('button')).toBeNull()
    ui.rerender(view())
    await act(async () => finish(Response.json(result)))
    expect(screen.queryByText('size_changed')).toBeNull()
    expect(request).toHaveBeenCalledTimes(1)
  },
)

it.each([...Object.keys(identity), 'read', 'run', 'unmount'])(
  'cancels an active byte check on %s change',
  async (key) => {
    let finish!: (response: Response) => void
    const request = vi
      .fn(
        (_url: string, _init: RequestInit) =>
          new Promise<Response>((done) => {
            finish = done
          }),
      )
      .mockResolvedValueOnce(Response.json(result))
    vi.stubGlobal('fetch', request)
    const ui = render(view())
    fireEvent.click(screen.getByText('Compare with Shared'))
    fireEvent.click(await screen.findByRole('button', { name: 'Check contents: empty' }))
    const signal = request.mock.calls[1]![1].signal
    if (key === 'unmount') ui.unmount()
    else
      ui.rerender(
        key === 'read' || key === 'run'
          ? view(identity, [key === 'read' ? 'background.run' : 'storage.shared.read'])
          : view({ ...identity, [key]: key === 'revision' ? 'b'.repeat(64) : 'changed' }),
      )
    expect(signal?.aborted).toBe(true)
    if (key !== 'unmount') ui.rerender(view())
    await act(async () =>
      finish(
        Response.json({
          ...identity,
          name: 'empty',
          status: 'match',
          observedAt: '2026-10-14T20:43:00Z',
        }),
      ),
    )
    expect(screen.queryByText('Contents match')).toBeNull()
    expect(request).toHaveBeenCalledTimes(2)
  },
)

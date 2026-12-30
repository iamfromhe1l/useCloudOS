import { afterEach, expect, it, vi } from 'vitest'

import { locate, readFolder, type Target } from './match-folder'

const target: Target = { path: 'Projects/Фото/e\u0301.txt', size: 42, kind: 'file' }
const file = { ...target, name: 'e\u0301.txt', modifiedAt: '2026-02-01T00:00:00Z' }
const other = { ...file, name: 'é.txt', path: 'Projects/Фото/é.txt' }
const page = (...entries: unknown[]) => ({ total: entries.length, offset: 0, limit: 100, entries })
afterEach(() => vi.unstubAllGlobals())

it('selects exact code points in either order and ignores directory byte allocation', () => {
  for (const entries of [
    [file, other],
    [other, file],
  ])
    expect(locate(page(...entries), target, false)).toEqual({ selected: file, others: [other] })
  expect(locate(page(other), target, false)).toBe('missing')
  const folder = { ...file, kind: 'directory', size: 4096 }
  expect(locate(page(folder), { ...target, kind: 'directory', size: 0 }, false)).toEqual({
    selected: folder,
    others: [],
  })
})

it.each([
  [page(), 'missing'],
  [page(file, file), 'unavailable'],
  [page({ ...file, path: 'Other/' + file.name }), 'unavailable'],
  [page({ ...file, name: 'wrong' }), 'unavailable'],
  [page({ ...file, size: 41 }), 'changed'],
  [page({ ...file, kind: 'symlink' }), 'changed'],
  [page({ ...file, kind: 'directory' }), 'changed'],
  [{ ...page(file), offset: 100 }, 'unavailable'],
  [{ ...page(file), total: 2 }, 'unavailable'],
  [{ ...page(file), total: 101 }, 'large'],
  [{}, 'unavailable'],
] as const)('fails safely for %j', (input, reason) =>
  expect(locate(input, target, false)).toBe(reason),
)

it('never broadens hidden scope, retries or requests contents', async () => {
  const path = 'Projects/.secret/a..b'
  const read = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify(page({ ...file, path, name: 'a..b' }))))
  vi.stubGlobal('fetch', read)
  const signal = new AbortController().signal
  for (const invalid of [path, '/a', 'Projects/../b', 'Projects/.upload-x', 'a'])
    expect(await readFolder({ ...target, path: invalid }, false, false, signal)).toBe('unavailable')
  expect(read).not.toHaveBeenCalled()
  expect(await readFolder({ ...target, path }, true, true, signal)).toMatchObject({
    selected: { path },
  })
  expect(read).toHaveBeenCalledTimes(1)
  expect(read).toHaveBeenCalledWith(
    '/api/apps/files/entries?path=Projects%2F%2Esecret&sort=name&hidden=1&offset=0&limit=100&q=a%2E%2Eb',
    expect.objectContaining({ cache: 'no-store', redirect: 'error', credentials: 'same-origin' }),
  )
})
it.each([
  [401, 'denied'],
  [403, 'denied'],
  [404, 'missing'],
  [503, 'unavailable'],
] as const)('does not expose a response for %i', async (status, result) => {
  const read = vi.fn().mockResolvedValue(new Response(JSON.stringify(page(file)), { status }))
  vi.stubGlobal('fetch', read)
  expect(await readFolder(target, false, false, new AbortController().signal)).toBe(result)
  expect(read).toHaveBeenCalledTimes(1)
})

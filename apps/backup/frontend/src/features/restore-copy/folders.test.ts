import { afterEach, expect, it, vi } from 'vitest'

import { decodePage, readFolders } from './folders'

const where = { path: 'Été', search: '', offset: 0 }
const row = { kind: 'directory', name: '重复', path: 'Été/重复' }
const data = { entries: [row], total: 1, limit: 100, offset: 0 }
afterEach(() => vi.unstubAllGlobals())
it('keeps the exact relative Unicode path, excluding links, files and unusable names', () => {
  const entries = [
    row,
    { name: 'e\u0301', kind: 'directory', path: 'Été/e\u0301' },
    ...['bad%', ' U', '\uFFFD', '\ud800'].map((name) => ({ ...row, name, path: 'Été/' + name })),
    ...['symlink', 'file'].map((kind) => ({ kind, name: kind, path: 'Été/' + kind })),
  ]
  expect(decodePage({ ...data, entries, total: entries.length }, where)).toEqual({
    folders: ['重复', 'e\u0301'],
    total: entries.length,
    skipped: true,
  })
})
it.each([
  undefined,
  null,
  {},
  { offset: 1 },
  { limit: 101 },
  { total: 2 },
  { total: 0 },
  { total: 50001 },
  { truncated: true },
  { scope: 'family' },
  { entries: [null] },
  { entries: [row, row], total: 2 },
  ...['.hidden', '../Other', 'a/b', ''].map((name) => ({
    entries: [{ ...row, name, path: 'Été/' + name }],
  })),
  { entries: [{ ...row, path: 'Other/重复' }] },
  { entries: [{ ...row, kind: 'link' }] },
])('rejects incomplete or mismatched listings %#', (fields) => {
  expect(() =>
    decodePage(fields && Object.keys(fields).length ? { ...data, ...fields } : fields, where),
  ).toThrow()
})
it.each([
  { path: '../bad' },
  { path: '.hidden' },
  { path: 'One/.private' },
  { path: '%' },
  { path: 'a'.repeat(256) },
  { offset: 1 },
  { search: '\n' },
  { search: '☀'.repeat(134) },
])('never sends invalid locations %#', async (fields) => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  await expect(readFolders({ ...where, ...fields }, new AbortController().signal)).rejects.toThrow()
  expect(fetch).not.toHaveBeenCalled()
})
it.each([206, 401, 403, 404, 503])(
  'refuses even a valid-looking body with HTTP %i',
  async (status) => {
    const fetch = vi.fn(async () => Response.json(data, { status }))
    vi.stubGlobal('fetch', fetch)
    await expect(readFolders(where, new AbortController().signal)).rejects.toThrow()
    expect(fetch).toHaveBeenCalledTimes(1)
  },
)

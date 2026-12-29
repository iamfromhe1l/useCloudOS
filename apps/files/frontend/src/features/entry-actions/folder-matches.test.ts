import { afterEach, expect, it, vi } from 'vitest'

import { decodeMatches, findMatches } from './folder-matches'

const scope = { path: 'Photos', hidden: false, complete: true }
const group = { size: 10, paths: ['Photos/a', 'Photos/Sub/a'] }
const totals = { files: 4, duplicateBytes: 10, groups: [group] }
const read = (value: unknown) => decodeMatches(value, 'Photos', false)
it('counts only repeated logical bytes and retains whole Shared paths', () => {
  const result = {
    files: 6,
    duplicateBytes: 30,
    groups: [group, { size: 10, paths: ['Photos/b', 'Photos/Sub/b', 'Photos/湖'] }],
  }
  expect(read({ ...scope, totals: result })).toEqual(result)
  for (const files of [0, 1000]) {
    const empty = { files, duplicateBytes: 0, groups: [] }
    expect(read({ ...scope, totals: empty })).toEqual(empty)
  }
  const hidden = { ...totals, groups: [{ ...group, paths: ['Photos/.a', 'Photos/b'] }] }
  expect(decodeMatches({ ...scope, hidden: true, totals: hidden }, 'Photos', true)).toEqual(hidden)
})
it.each(['limit', 'changed', 'unsupported', 'unavailable'])(
  'partial %s has no totals',
  (reason) => {
    const partial = { ...scope, complete: false, reason }
    expect(read(partial)).toBe(reason)
    expect(read({ ...partial, totals })).toBe('unavailable')
  },
)
it.each([
  'Photos2/a',
  '/Photos/a',
  'Photos/../a',
  'Photos//a',
  'Photos/a',
  'Photos/a/b',
  'Photos/b/.a',
  'Photos/b/.upload-t',
  'Photos/a%2fb',
  'Photos/b\\a',
  'Photos/\u202eabc',
  'Photos/\n',
  'Photos/' + 'b/'.repeat(33) + 'c',
])('rejects cross-scope, unsafe or impossible member %#', (path) => {
  expect(
    read({ ...scope, totals: { ...totals, groups: [{ ...group, paths: ['Photos/a', path] }] } }),
  ).toBe('unavailable')
})
it.each([
  { path: 'Other' },
  { hidden: true },
  { complete: 1 },
  { extra: 1 },
  { reason: 'changed' },
  { complete: false },
])('checks identity and shape %#', (change) => {
  expect(read({ ...scope, totals, ...change })).toBe('unavailable')
})
it.each([
  { files: 1 },
  { files: 1001 },
  { files: 2.5 },
  { files: -1 },
  { duplicateBytes: 9 },
  { duplicateBytes: NaN },
  { groups: [group, group], duplicateBytes: 20 },
  { groups: [{ ...group, extra: 1 }] },
  { groups: [{ size: 0, paths: group.paths }], duplicateBytes: 0 },
  { groups: [{ size: 1.5, paths: group.paths }], duplicateBytes: 1.5 },
  { groups: [{ size: 67108865, paths: group.paths }], duplicateBytes: 67108865 },
  { groups: [{ ...group, paths: ['Photos/a'] }], duplicateBytes: 0 },
  {
    groups: Array.from({ length: 51 }, (_, i) => ({
      size: 1,
      paths: ['Photos/a' + i, 'Photos/b' + i],
    })),
    files: 102,
    duplicateBytes: 51,
  },
])('checks bounds, members and exact arithmetic %#', (change) => {
  expect(read({ ...scope, totals: { ...totals, ...change } })).toBe('unavailable')
})
afterEach(() => vi.unstubAllGlobals())
it('never requests root, unsafe or excluded hidden scope', async () => {
  const get = vi.fn()
  vi.stubGlobal('fetch', get)
  for (const p of ['', '..', 'Photos/.hidden', 'Photos/.upload-secret'])
    expect(await findMatches(p, false, new AbortController().signal)).toBe('unavailable')
  expect(get).not.toHaveBeenCalled()
})
it.each([400, 401, 403, 408, 429, 504, 206, 503])('discards numbers on HTTP %i', async (status) => {
  vi.stubGlobal('fetch', async () => Response.json({ ...scope, totals }, { status }))
  expect(typeof (await findMatches('Photos', false, new AbortController().signal))).toBe('string')
})
it('bounds serialized input before decoding', async () => {
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response(JSON.stringify({ ...scope, totals }) + ' '.repeat(256 * 1024), {
        headers: { 'Content-Type': 'application/json' },
      }),
  )
  expect(await findMatches('Photos', false, new AbortController().signal)).toBe('unavailable')
})

import { expect, it } from 'vitest'

import { decodeUsage, safeFolder } from './folder-usage'

const base = { path: 'Projects', hidden: false }
const totals = { bytes: 7, files: 1, folders: 1, largest: [{ name: 'Items', bytes: 7 }] }
const complete = { ...base, complete: true, totals }
const read = (value: unknown) => decodeUsage(value, base.path, false)
it('allows empty and nonempty complete responses', () => {
  expect(read(complete)).toEqual(totals)
  const empty = { bytes: 0, files: 0, folders: 0, largest: [] }
  expect(read({ ...complete, totals: empty })).toEqual(empty)
})
it.each(['limit', 'timeout', 'changed', 'unsupported', 'unavailable'])(
  'never renders partial totals for %s',
  (reason) => {
    const incomplete = { ...base, complete: false, reason }
    expect(read(incomplete)).toBe(reason)
    expect(read({ ...incomplete, totals })).toBe('unavailable')
  },
)
it.each(
  [
    null,
    {},
    { ...complete, path: 'Other' },
    { ...complete, hidden: true },
    { ...complete, extra: true },
    { ...complete, complete: 'true' },
    ...[
      { files: -1 },
      { files: 0 },
      { folders: 10000 },
      { folders: 0 },
      { bytes: 1.1 },
      { bytes: Number.MAX_SAFE_INTEGER + 1 },
      { largest: null },
      { largest: [] },
      { largest: [{ name: 'child', bytes: 8 }] },
      {
        folders: 2,
        largest: [
          { name: 'x', bytes: 2 },
          { name: 'x', bytes: 2 },
        ],
      },
      {
        folders: 2,
        largest: [
          { name: 'x', bytes: 1 },
          { name: 'y', bytes: 2 },
        ],
      },
      { folders: 6, largest: Array.from({ length: 6 }, (_, i) => ({ name: String(i), bytes: 1 })) },
    ].map((part) => ({ ...complete, totals: { ...totals, ...part } })),
  ].map((value) => [value]),
)('rejects inconsistent response %#', (value) => expect(read(value)).toBe('unavailable'))
it.each([
  '',
  '..',
  '.',
  'x/y',
  'x\\y',
  '%2F',
  'a\n',
  'a\u202e',
  'a'.repeat(256),
  '.upload-x',
  '.hidden',
])('rejects unsafe or hidden child %j', (name) => {
  expect(read({ ...complete, totals: { ...totals, largest: [{ name, bytes: 1 }] } })).toBe(
    'unavailable',
  )
})
it('binds hidden names to explicit visibility', () => {
  expect(safeFolder('Projects/.old', false)).toBe(false)
  expect(safeFolder('Projects/.old', true)).toBe(true)
  const shown = { ...totals, largest: [{ name: '.old', bytes: 1 }] }
  expect(decodeUsage({ ...complete, hidden: true, totals: shown }, base.path, true)).toEqual(shown)
})

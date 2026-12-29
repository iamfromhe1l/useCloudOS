import { afterEach, expect, it, vi } from 'vitest'

import { compareSnapshots, decodeDiff } from './diffReport'

const pair = {
  plan: 'primary',
  source: 'Work A',
  from: 'A',
  fromRevision: 'a'.repeat(64),
  to: 'B',
  toRevision: 'b'.repeat(64),
}
const row = {
  path: 'Images/book',
  status: 'changed',
  fromSize: 5,
  toSize: 5,
}
const summary = { added: 0, removed: 0, changed: 1, typeChanged: 0, unchanged: 7 }
const report = { ...pair, complete: true, summary, changes: [row] }
afterEach(() => vi.unstubAllGlobals())
it('allows changed bytes of the same length and no changes', () => {
  expect(decodeDiff(report, pair).changes).toEqual([row])
  expect(
    decodeDiff({ ...report, summary: { ...summary, changed: 0 }, changes: [] }, pair).changes,
  ).toEqual([])
})
it.each([
  { complete: false },
  { from: 'B' },
  { source: 'Other' },
  { plan: 'other' },
  { fromRevision: pair.toRevision },
  { toRevision: 'wrong' },
  { to: 'A' },
  { hash: 'x' },
  { summary: { ...summary, changed: 2 } },
  { summary: { ...summary, unchanged: -1 } },
  { changes: null },
  { entries: [] },
  { changes: [{ ...row, fromKind: 'directory', fromSize: 0 }] },
  { changes: [{ ...row, toSize: 0.5 }] },
  {
    changes: [{ ...row, status: 'typeChanged' }],
    summary: { ...summary, changed: 0, typeChanged: 1 },
  },
  { changes: [{ ...row, extra: true }] },
])('rejects incompatible report %#', (patch) => {
  expect(() => decodeDiff({ ...report, ...patch }, pair)).toThrow()
})
it.each(['', '/etc', '../escape', 'A//B', 'A/.', 'A/..', 'A\\B', 'A\n', '\u202e', 'x'.repeat(256)])(
  'rejects unsafe path %#',
  (path) => {
    expect(() => decodeDiff({ ...report, changes: [{ ...row, path }] }, pair)).toThrow()
  },
)
it('checks directory sizes and omitted sides', () => {
  const added = { status: 'added', toKind: 'directory', toSize: 0, path: 'Empty' }
  const single = { ...report, summary: { ...summary, changed: 0, added: 1 } }
  expect(decodeDiff({ ...single, changes: [added] }, pair).changes).toEqual([added])
  for (const patch of [
    { toSize: 1 },
    { fromKind: 'file' },
    { toKind: null },
    { toKind: 'symlink' },
  ])
    expect(() => decodeDiff({ ...single, changes: [{ ...added, ...patch }] }, pair)).toThrow()
})
it('checks order, uniqueness, row count and UTF-8 budget', () => {
  const rows = (paths: string[]) => ({
    ...report,
    summary: { ...summary, changed: paths.length },
    changes: paths.map((path) => ({ ...row, path })),
  })
  const ids = Array.from({ length: 256 }, (_, i) => String(i).padStart(3, '0'))
  expect(decodeDiff(rows(ids), pair).changes).toHaveLength(256)
  for (const paths of [
    ['b', 'a'],
    ['a', 'a'],
    [...ids, 'z'],
    ids.map((id) => id + '/文' + '文'.repeat(84)),
  ])
    expect(() => decodeDiff(rows(paths), pair)).toThrow()
})
it('rejects oversized streamed JSON and old TAR replies', async () => {
  for (const response of [
    new Response(JSON.stringify(report) + ' '.repeat(512 * 1024), {
      headers: { 'Content-Type': 'application/json' },
    }),
    new Response(JSON.stringify(report), { headers: { 'Content-Type': 'application/x-tar' } }),
  ]) {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
    await expect(compareSnapshots(pair, new AbortController().signal)).rejects.toThrow()
  }
})
it('bounds the combined represented bytes across paths and sides', () => {
  const half = 2 ** 29
  const changes = [
    { path: 'A', status: 'added', toKind: 'file', toSize: half },
    { path: 'B', status: 'removed', fromKind: 'file', fromSize: half },
  ]
  const mixed = { ...report, summary: { ...summary, changed: 0, added: 1, removed: 1 }, changes }
  expect(decodeDiff(mixed, pair).changes).toEqual(changes)
  changes[0]!.toSize = half + 1
  expect(() => decodeDiff(mixed, pair)).toThrow()
})
it('rejects two empty files marked changed', () => {
  expect(() =>
    decodeDiff({ ...report, changes: [{ ...row, fromSize: 0, toSize: 0 }] }, pair),
  ).toThrow()
})
it('accepts the canonical changed row up to the combined limit, including an empty side', () => {
  const changed = (fromSize: number, toSize: number) => ({
    ...report,
    changes: [{ ...row, fromSize, toSize }],
  })
  expect(decodeDiff(changed(0, 2 ** 30), pair).changes).toHaveLength(1)
  expect(() => decodeDiff(changed(1, 2 ** 30), pair)).toThrow()
  expect(() =>
    decodeDiff({ ...report, changes: [{ ...row, fromKind: 'file', toKind: 'file' }] }, pair),
  ).toThrow()
})

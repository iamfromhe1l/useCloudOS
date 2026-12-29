import { afterEach, expect, it, vi } from 'vitest'

import { matches, searchRoute, searchSnapshot } from './searchReport'
const scope = { plan: 'default', source: 'Docs', snapshot: 'a', revision: 'f'.repeat(64) }
const file = { path: 'B/a', kind: 'file', size: 0 }
const good = { ...scope, query: 'a', complete: true, matches: [file] }
afterEach(() => vi.unstubAllGlobals())
it('preserves literal input, UTF-8 size and the exact serialized budget', () => {
  const q = ' A+?&/я '
  const url = searchRoute(scope, q)!
  expect(new URLSearchParams(url.split('?')[1]).get('q')).toBe(q)
  expect(searchRoute(scope, 'я'.repeat(128))).toBeDefined()
  const room = 8192 - url.split('?')[1]!.length
  const long = { ...scope, plan: 'x'.repeat(room + scope.plan.length) }
  expect(searchRoute(long, q)).toBeDefined()
  expect(searchRoute({ ...long, source: long.source + 'x' }, q)).toBeUndefined()
})
it.each(['', '  ', 'a\n', '\ud800', 'я'.repeat(128) + 'x'])('blocks unsafe query %j', (q) =>
  expect(searchRoute(scope, q)).toBeUndefined(),
)
it('accepts directories, empty matches and UTF-8 ordering', () => {
  const rows = [file, { ...file, path: '\ue000/a', kind: 'directory' }, { ...file, path: '😀/a' }]
  for (const list of [rows, []])
    expect(matches({ ...good, matches: list }, scope, 'a')).toEqual(list)
})
it.each([
  { plan: 'x' },
  { snapshot: 'b' },
  { source: 'X' },
  { revision: 'x' },
  { query: 'A' },
  { complete: false },
  { extra: 1 },
  { matches: null },
  { matches: [file, file] },
  { matches: [{ ...file, path: 'Z/a' }, file] },
  {
    matches: Array.from({ length: 101 }, (_, i) => ({
      ...file,
      path: 'a' + String(i).padStart(3, '0'),
    })),
  },
  {
    matches: Array.from({ length: 90 }, (_, i) => ({
      ...file,
      path: String(i + 10) + '/' + ('x'.repeat(250) + '/').repeat(3) + 'a',
    })),
  },
  ...[
    { size: -1 },
    { size: 1.5 },
    { size: 2 ** 53 },
    { kind: 'directory', size: 1 },
    { kind: 'link' },
    { hash: 'x' },
    ...['/a', '../a', 'a.', 'a./x', 'a//b', 'a:', 'a\u0000', 'a\ud800', '.upload-a'].map(
      (path) => ({ path }),
    ),
  ].map((delta) => ({ matches: [{ ...file, ...delta }] })),
])('rejects invalid report %#', (delta) =>
  expect(() => matches({ ...good, ...delta }, scope, 'a')).toThrow(),
)
it('rejects oversized valid JSON before rendering', async () => {
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response(JSON.stringify(good) + ' '.repeat(262144), {
        headers: { 'Content-Type': 'application/json' },
      }),
  )
  await expect(searchSnapshot(scope, 'a', new AbortController().signal)).rejects.toThrow()
})
it.each([
  ['file', 64],
  ['directory', 63],
] as const)('checks %s component depth', (kind, depth) => {
  const path =
    Array(depth - 1)
      .fill('x')
      .join('/') + '/a'
  const matchesAt = (name: string) =>
    matches({ ...good, matches: [{ ...file, kind, path: name }] }, scope, 'a')
  expect(matchesAt(path)).toHaveLength(1)
  expect(() => matchesAt('x/' + path)).toThrow()
})
it('checks literal folded matches, not patterns', () => {
  const check = (query: string) =>
    matches({ ...good, query, matches: [{ ...file, path: 'Docs/План[1].txt' }] }, scope, query)
  expect(check('план[1]')).toHaveLength(1)
  expect(() => check('план.*')).toThrow()
})
const check = (paths: string[], query = 'private', sizes: number[] = [], dirs: string[] = []) =>
  matches(
    {
      ...good,
      query,
      matches: paths.map((path, i) => ({
        path,
        kind: dirs.includes(path) ? 'directory' : 'file',
        size: sizes[i] ?? 0,
      })),
    },
    scope,
    query,
  )
it('preserves the decomposed spelling through search and selection', () => {
  const q = 'E\u0301'
  expect(searchRoute(scope, q)).toContain('q=E%CC%81')
  expect(check(['a/e\u0301'], q)[0]?.path).toBe('a/e\u0301')
  expect(() => check(['e\u0301'], 'é')).toThrow()
  expect(() => check(['é'], q)).toThrow()
  expect(check(['ς'], 'Σ')).toHaveLength(1)
  expect(check(['K'], 'K')).toHaveLength(1)
  expect(() => check(['ß'], 'ss')).toThrow()
})
it.each([
  ['PRIVATE', 'private'],
  ['A/private', 'a/private2'],
  ['K/private', 'K/private2'],
  ['private', 'private/a'],
  ['private/a'],
])('rejects aliases and impossible ancestry %#', (...paths) => expect(() => check(paths)).toThrow())
it('accounts for explicit matching and implicit nonmatching directories', () => {
  expect(check(['private', 'private/a'], 'private', [], ['private'])).toHaveLength(2)
  expect(check(['a/private', 'a/private2'])).toHaveLength(2)
})
it('bounds headers, padded payload and end markers', () => {
  const max = 2 ** 30
  expect(check(['private'], 'private', [max - 1536])).toHaveLength(1)
  expect(() => check(['private'], 'private', [max - 1535])).toThrow()
  expect(() => check(['a/private'], 'private', [max - 1536])).toThrow()
  expect(check(['a/private', 'a/private2'], 'private', [max - 3072, 1])).toHaveLength(2)
  expect(() => check(['a/private', 'a/private2'], 'private', [max - 3072, 513])).toThrow()
})
it('bounds UTF-8 paths at 64 KiB inclusive', () => {
  const paths = Array.from(
    { length: 64 },
    (_, i) =>
      String(i).padStart(3, '0') +
      '/' +
      ('x'.repeat(249) + '/').repeat(4) +
      'a'.repeat(13) +
      'private',
  )
  expect(check(paths)).toHaveLength(64)
  paths[63] += 'x'
  expect(() => check(paths)).toThrow()
})

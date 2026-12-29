import { afterEach, expect, it, vi } from 'vitest'

import { matches, searchRoute, searchSnapshot } from './searchReport'
const scope = { plan: 'default', source: 'Docs', snapshot: 'a', revision: 'f'.repeat(64) }
const file = { path: 'A/a', kind: 'file', size: 0 }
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
      path: String(i + 10) + '/' + ('a'.repeat(250) + '/').repeat(3) + 'a',
    })),
  },
  ...[
    { size: -1 },
    { size: 1.5 },
    { size: 2 ** 53 },
    { kind: 'directory', size: 1 },
    { kind: 'link' },
    { hash: 'x' },
    ...[
      '/a',
      '../a',
      'a.',
      'a./x',
      'a/e\u0301',
      'a//b',
      'a:',
      'a\u0000',
      'a\ud800',
      '.upload-a',
    ].map((path) => ({ path })),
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
  const path = Array(depth).fill('a').join('/')
  const matchesAt = (name: string) =>
    matches({ ...good, matches: [{ ...file, kind, path: name }] }, scope, 'a')
  expect(matchesAt(path)).toHaveLength(1)
  expect(() => matchesAt(path + '/a')).toThrow()
})
it('checks literal folded matches, not patterns', () => {
  const check = (query: string) =>
    matches({ ...good, query, matches: [{ ...file, path: 'Docs/План[1].txt' }] }, scope, query)
  expect(check('план[1]')).toHaveLength(1)
  expect(() => check('план.*')).toThrow()
})

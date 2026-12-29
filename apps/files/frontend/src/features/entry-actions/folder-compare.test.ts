import { afterEach, expect, it, vi } from 'vitest'

import { compareFolders, decodeComparison, type Scope } from './folder-compare'

const scope: Scope = { left: 'Photos', right: 'Photos-copy', mode: 'content', hidden: false }
const summary = {
  onlyLeft: 1,
  onlyRight: 1,
  sizeChanged: 1,
  typeChanged: 1,
  contentChanged: 1,
  sameSize: 0,
  sameDirectory: 1,
  sameContent: 1,
}
const differences = [
  { path: 'A', status: 'onlyLeft', leftKind: 'directory', leftSize: 0 },
  { path: 'B', status: 'onlyRight', rightKind: 'file', rightSize: 1 },
  { path: 'C', status: 'sizeChanged', leftSize: 0, rightSize: 5 },
  {
    path: 'D',
    status: 'typeChanged',
    leftKind: 'file',
    leftSize: 6,
    rightKind: 'directory',
    rightSize: 0,
  },
  { path: 'E/F', status: 'contentChanged', leftSize: 7, rightSize: 7 },
]
const report = { ...scope, complete: true, summary, differences }
function rejects(patch: object) {
  expect(decodeComparison({ ...report, ...patch }, scope)).toBe('unavailable')
}
function mutate(index: number, patch: object) {
  rejects({ differences: differences.map((row, i) => (i === index ? { ...row, ...patch } : row)) })
}
afterEach(() => vi.unstubAllGlobals())
it('checks every status, allowing an empty folder, zero byte file and same-size mismatch', () => {
  expect(decodeComparison(report, scope)).toEqual({ summary, differences })
})
it('keeps partial results free of totals and names', () => {
  for (const reason of ['limit', 'changed', 'unsupported', 'unavailable']) {
    expect(decodeComparison({ ...scope, complete: false, reason }, scope)).toBe(reason)
    rejects({ complete: false, reason })
  }
})
it('requires exact roots, mode, hidden and schema', () => {
  for (const key of Object.keys(report)) rejects({ [key]: undefined })
  for (const patch of [
    { left: scope.right },
    { right: scope.left },
    { mode: 'metadata' },
    { hidden: true },
    { hash: 'x' },
    { summary: { ...summary, count: 2 } },
  ])
    rejects(patch)
  for (const key of Object.keys(summary))
    for (const value of [undefined, -1, 0.5, '1'])
      rejects({ summary: { ...summary, [key]: value } })
})
it('enforces each row shape and file and directory sizes', () => {
  for (const [i, row] of differences.entries()) {
    for (const key of Object.keys(row)) mutate(i, { [key]: undefined })
    mutate(i, { digest: 'x' })
  }
  mutate(0, { leftSize: 1 })
  mutate(1, { rightSize: 2 ** 53 })
  mutate(2, { leftSize: 5 })
  mutate(2, { rightSize: -1 })
  mutate(3, { rightKind: 'file' })
  mutate(3, { leftKind: 'symlink' })
  mutate(4, { rightSize: 1 })
  mutate(4, { leftSize: 0, rightSize: 0 })
})
it('enforces ordering, safe paths, visible scope and ancestor types', () => {
  for (const path of [
    '',
    '/x',
    '../bad',
    '.hidden',
    'A/.upload-part',
    'A//x',
    'A/..',
    'A/\u202ex',
    'A'.repeat(256),
    'A/'.repeat(33) + 'x',
  ])
    mutate(0, { path })
  mutate(1, { path: 'A' })
  mutate(4, { path: 'D/x' })
  rejects({ differences: [...differences].reverse() })
  rejects({ summary: { ...summary, sameDirectory: 0 } })
  const visible = { ...scope, hidden: true }
  const row = { ...differences[0], path: '.visible' }
  expect(
    decodeComparison(
      { ...report, ...visible, differences: [row, ...differences.slice(1)] },
      visible,
    ),
  ).toMatchObject({ summary })
})
it('rejects impossible counts, mode contradictions, over-budget reads and paths', () => {
  for (const patch of [
    { sameSize: 1 },
    { contentChanged: 0 },
    { typeChanged: 2 },
    { sameDirectory: 5000 },
    { sameContent: 500 },
  ])
    rejects({ summary: { ...summary, ...patch } })

  const metadata: Scope = { ...scope, mode: 'metadata' }
  expect(decodeComparison({ ...report, ...metadata }, metadata)).toBe('unavailable')
  for (const n of [256, 257]) {
    const rows = Array.from({ length: n }, (_, i) => ({
      ...differences[1],
      rightSize: 1,
      path: 'E/' + String(i).padStart(3, '0') + 'x'.repeat(n === 256 ? 252 : 0),
    }))
    rejects({
      differences: rows,
      summary: {
        ...summary,
        onlyRight: n,
        onlyLeft: 0,
        sizeChanged: 0,
        contentChanged: 0,
        typeChanged: 0,
      },
    })
  }
})
it('does not issue a request for nested, identical, internal, hidden or empty roots', async () => {
  const fn = vi.fn()
  vi.stubGlobal('fetch', fn)
  for (const right of ['', scope.left, 'Photos/sub', '.private', '.upload-a', '../x']) {
    expect(await compareFolders({ ...scope, right }, new AbortController().signal)).toBe(
      'unavailable',
    )
  }
  expect(fn).not.toHaveBeenCalled()
})
it('rejects non-JSON, malformed and oversized responses and does not retry', async () => {
  for (const response of [
    new Response(JSON.stringify(report)),
    Response.json(report, { status: 206 }),
    new Response('{', { headers: { 'content-type': 'application/json' } }),
    new Response(JSON.stringify(report) + ' '.repeat(256 * 1024), {
      headers: { 'content-type': 'application/json' },
    }),
  ]) {
    const fn = vi.fn(async () => response)
    vi.stubGlobal('fetch', fn)
    expect(await compareFolders(scope, new AbortController().signal)).toBe('unavailable')
    expect(fn).toHaveBeenCalledTimes(1)
  }
})
it('rejects an implied common folder under a one-sided ancestor', () => {
  const rows = [differences[0], { ...differences[0], path: 'A/child/item' }]
  rejects({
    differences: rows,
    summary: {
      ...summary,
      onlyLeft: 2,
      onlyRight: 0,
      contentChanged: 0,
      sizeChanged: 0,
      typeChanged: 0,
    },
  })
})
it('accepts escaped names and rejects duplicate fields and rounded numbers on wire', async () => {
  const rows = [{ ...differences[0], path: 'A&1' }, ...differences.slice(1)]
  const raw = JSON.stringify({ ...report, differences: rows }).replace('&', '\\u0026')
  const get = async (body: string) => {
    vi.stubGlobal(
      'fetch',
      async () => new Response(body, { headers: { 'content-type': 'application/json' } }),
    )
    return compareFolders(scope, new AbortController().signal)
  }
  expect(await get(raw)).toEqual({ summary, differences: rows })
  expect(await get(raw.replace('{"left"', '{"left":"other","left"'))).toBe('unavailable')
  expect(await get(raw.replace('"leftSize":7', '"leftSize":7.0000000000000001'))).toBe(
    'unavailable',
  )
})
it('accepts exactly MAX_SAFE_INTEGER across both trees and rejects one more byte', () => {
  const rows = differences.map((row, i) =>
    i === 1 ? { ...row, rightSize: Number.MAX_SAFE_INTEGER - 25 } : row,
  )
  expect(decodeComparison({ ...report, differences: rows }, scope)).toMatchObject({ summary })
  mutate(1, { rightSize: Number.MAX_SAFE_INTEGER - 24 })
})
it('bounds represented content reads independently of logical sizes', () => {
  const rows = differences.map((row, i) =>
    i === 4 ? { ...row, leftSize: 67108864, rightSize: 67108864 } : row,
  )
  expect(decodeComparison({ ...report, differences: rows }, scope)).toMatchObject({ summary })
  mutate(4, { leftSize: 67108865, rightSize: 67108865 })
})
it('at 32 separators permits a file but no directory on either side', () => {
  for (const i of [0, 1, 3]) {
    const rows = differences.map((r, j) => (i === j ? { ...r, path: r.path + '/x'.repeat(32) } : r))
    const data = { ...report, summary: { ...summary, sameDirectory: 33 }, differences: rows }
    if (i === 1) expect(decodeComparison(data, scope)).toMatchObject({ differences: rows })
    else expect(decodeComparison(data, scope)).toBe('unavailable')
  }
})

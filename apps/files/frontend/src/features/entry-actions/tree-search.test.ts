import { expect, it } from 'vitest'

import { treeResults, validTerm } from './tree-search'

const file = { path: 'Docs/A/Отчёт', kind: 'file', size: 0 }
const report = { root: 'Docs', query: 'отчёт', hits: [file], reason: '' }
const decode = (v: unknown) => treeResults(v, report.root, report.query)

it('bounds literal terms in UTF-8 bytes', () => {
  for (const q of ['?', '*', 'ё'.repeat(50), 'e\u0301']) expect(validTerm(q)).toBe(true)
  for (const q of [' ', '../', 'a\\b', '\u202e', '\n', 'ё'.repeat(51)])
    expect(validTerm(q)).toBe(false)
})
it('distinguishes empty results from incomplete or invalid responses', () => {
  expect(decode(report)).toEqual([file])
  expect(decode({ ...report, hits: [] })).toEqual([])
  for (const reason of ['unsupported', 'limit', 'timeout', 'changed', 'unavailable']) {
    expect(decode({ ...report, reason, hits: [] })).toBe('incomplete')
    expect(decode({ ...report, reason })).toBe('unavailable')
  }
})
it('rejects stale, ambiguous or out-of-scope hits', () => {
  for (const change of [
    { root: 'Other' },
    { query: 'A' },
    { hits: [file, file] },
    { hits: [], reason: ['limit'] },
    { hits: [{ ...file, size: -1 }] },
  ])
    expect(decode({ ...report, ...change })).toBe('unavailable')
  for (const path of ['DocsOther/Отчёт', 'Docs/../Отчёт', 'Docs/.private/Отчёт'])
    expect(decode({ ...report, hits: [{ ...file, path }] })).toBe('unavailable')
})

it('compares the basename only when the browser can reproduce Go casing', () => {
  const read = (query: string, name: string) =>
    treeResults(
      { ...report, query, hits: [{ ...file, path: 'Docs/report/' + name }] },
      report.root,
      query,
    )
  expect(read('report', 'other.txt')).toBe('unavailable')
  expect(read('report', 'REPORT.txt')).toHaveLength(1)
  expect(read('οσ', 'ΟΣ')).toHaveLength(1)
  expect(read('iz', 'İZ')).toHaveLength(1)
  expect(read('e\u0301', 'E\u0301')).toHaveLength(1)
})
it('requires increasing UTF-8 byte order and a combined 32 KiB path budget', () => {
  const read = (names: string[]) =>
    decode({ ...report, hits: names.map((name) => ({ ...file, path: 'Docs/' + name + '/Отчёт' })) })
  const sorted = ['\ue000', '𐀀']
  expect(read(sorted)).toHaveLength(2)
  expect(read(sorted.reverse())).toBe('unavailable')
  const names = Array.from(
    { length: 64 },
    (_, i) =>
      String(i).padStart(2, '0') +
      '/' +
      'a'.repeat(240) +
      '/' +
      'б'.repeat(120) +
      '/' +
      'x'.repeat(11),
  )
  expect(new TextEncoder().encode('Docs/' + names[0] + '/Отчёт')).toHaveLength(512)
  expect(read(names)).toHaveLength(64)
  names[63] += 'x'
  expect(read(names)).toBe('unavailable')
})

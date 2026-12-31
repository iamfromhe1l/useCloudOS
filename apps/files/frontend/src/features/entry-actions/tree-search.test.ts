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

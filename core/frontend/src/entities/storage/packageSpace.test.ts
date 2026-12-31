import { expect, it } from 'vitest'

import { packageReport } from './packageSpace'

const first = { id: 'first', version: '1.0.0', archiveBytes: 512, expandedBytes: 1024 }
const second = { ...first, id: 'second', expandedBytes: 2048 }
it('orders unpacked sizes without adding archives or guessing missing values', () => {
  const data = { owner: 'owner', packages: [first, second] }
  expect(packageReport(data, 'owner')).toEqual({ rows: [second, first], known: 2, total: 3072 })
  expect(
    packageReport({ ...data, packages: [first, { ...second, expandedBytes: null }] }, 'owner'),
  ).toMatchObject({ known: 1, total: null })
  expect(() => packageReport(data, 'other')).toThrow()
})
it('rejects invalid, duplicate or unbounded observations', () => {
  for (const packages of [
    [first, first],
    [{ ...first, expandedBytes: -1 }],
    [{ ...first, archiveBytes: 0 }],
    [{ ...first, id: '../notes' }],
    [{ ...first, version: '/' }],
    Array.from({ length: 129 }, (_, i) => ({ ...first, id: 'a' + i })),
  ]) {
    expect(() => packageReport({ owner: 'owner', packages }, 'owner')).toThrow()
  }
})

function reportVersion(version: string) {
  return packageReport({ owner: 'owner', packages: [{ ...first, version }] }, 'owner')
}

it.each([
  '1..',
  '1.2.3+bad..meta',
  '1.2',
  '01.2.3',
  '1.2.3-rc.01',
  '1.2.3-',
  '1.2.3+',
  '1.2.3\n',
  '1.2.18446744073709551616',
  '1.2.3+' + 'a'.repeat(250),
])('rejects malformed or oversized package version %s', (version) => {
  expect(() => reportVersion(version)).toThrow('Invalid package')
})

it.each([
  '0.0.0',
  '18446744073709551615.0.1-0.01a+build.001',
  '1.2.3+' + 'a'.repeat(122),
  '1.2.3+' + 'a'.repeat(123),
  '1.2.3+' + 'a'.repeat(249),
])('preserves valid package version %s', (version) => {
  expect(reportVersion(version).rows[0]?.version).toBe(version)
})

it('only accepts an unavailable version with an unknown measurement', () => {
  const unknown = { ...second, version: null, expandedBytes: null }
  expect(packageReport({ owner: 'owner', packages: [unknown, first] }, 'owner')).toEqual({
    rows: [first, unknown],
    known: 1,
    total: null,
  })
  expect(() =>
    packageReport({ owner: 'owner', packages: [{ ...second, version: null }] }, 'owner'),
  ).toThrow()
})

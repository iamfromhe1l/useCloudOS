import { expect, it } from 'vitest'

import { inventorySummary, matches, prepare, serialize } from './report'

const point = {
  planId: 'sensitive-plan',
  snapshot: 'a'.repeat(64),
  savedAt: '2026-10-01T00:00:00.000Z',
}
const json = (applications: unknown[]) => JSON.stringify({ applications }, null, 2) + '\n'
const file = (text: string) => new File([text], 'inventory-partial.json')
const app = { id: 'books', name: 'Library', version: '1.0.0' }
it('distinguishes missing fields, an empty list and the portable ceiling', () => {
  expect(inventorySummary(json([])).metadata).toBe('empty')
  expect(inventorySummary(json([app, { id: 'music' }]))).toMatchObject({
    entries: 2,
    metadata: 'incomplete',
    missingNames: 1,
    missingVersions: 1,
  })
  const rows = Array.from({ length: 256 }, (_, i) => ({ ...app, id: 'books-' + i }))
  expect(inventorySummary(json(rows))).toMatchObject({
    atLimit: true,
    metadata: 'listed-fields-present',
  })
  expect(() => inventorySummary(json([...rows, app]))).toThrow()
})
it.each([
  '{}',
  json([null]),
  json([app, app]),
  json([{ ...app, name: '/private' }]),
  json([{ ...app, version: '3.1.0+build' }]),
  json([{ ...app, secret: 'extra' }]),
  json([app]).replace('"books"', '"books", "id": "books"'),
  json([{ id: 'a'.repeat(64) }]),
  json([{ ...app, name: 'a'.repeat(101) }]),
  json([{ id: 'bad\nid' }]),
])('rejects nonportable inventory %#', (raw) => {
  expect(() => inventorySummary(raw)).toThrow()
})
it('checks byte bounds and fatal UTF-8 before trusting JSON', async () => {
  await expect(prepare(file(' '.repeat(131073)), point)).rejects.toThrow()
  await expect(prepare(new File([Uint8Array.of(255)], 'x'), point)).rejects.toThrow()
  await expect(prepare(file(json([])), { ...point, snapshot: '' })).rejects.toThrow()
})
it('recomputes the entire report and never exports app labels or raw identities', async () => {
  const input = file(json([app]))
  const report = await prepare(input, point)
  const raw = serialize(report)
  expect(raw).not.toMatch(/Library|books|sensitive-plan|aaaaaaa|1\.0\.0/)
  expect(report).toMatchObject({
    inventoryCompleteness: 'unknown',
    configuration: 'unverified',
    appData: 'unverified',
    password: 'unverified',
    repositoryCopy: 'unverified',
  })
  expect(await matches(file(raw), await prepare(input, point))).toBe(true)
  for (const changed of [
    { ...point, planId: 'other' },
    { ...point, snapshot: 'b'.repeat(64) },
    { ...point, savedAt: '2026-11-01T00:00:00.000Z' },
  ]) {
    expect(await matches(file(raw), await prepare(input, changed))).toBe(false)
  }
  expect(
    await matches(file(raw), await prepare(file(json([{ ...app, id: 'another' }])), point)),
  ).toBe(false)
  for (const altered of [
    raw.replace('"version": 1', '"version": 2'),
    raw.replace('unverified', 'verified'),
    raw + '{}',
    raw.slice(0, -3),
  ])
    expect(await matches(file(altered), report)).toBe(false)
  await expect(matches(file('x'.repeat(2049)), report)).rejects.toThrow()
})

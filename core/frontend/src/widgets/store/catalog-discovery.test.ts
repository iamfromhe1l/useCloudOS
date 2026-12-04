import { describe, expect, it } from 'vitest'

import { selectCatalog } from './catalog-discovery'

const make = (id: string, name: string, description = '', author = '') => ({
  manifest: { metadata: { id, name, description, author } },
})
const apps = [
  make('a', 'Alpha', 'photo editor', 'Acme'),
  make('b', 'Beta', 'music player', 'Globex'),
  make('c', 'Gamma', 'Photo booth', 'acme corp'),
]

describe('selectCatalog', () => {
  it('features the first entry only for unfiltered All with blank query', () => {
    const r = selectCatalog(apps, '  ')
    expect(r.featured?.manifest.metadata.id).toBe('a')
    expect(r.results.map((x) => x.manifest.metadata.id)).toEqual(['b', 'c'])
  })
  it('does not mutate input', () => {
    const copy = [...apps]
    selectCatalog(apps, '')
    expect(apps).toEqual(copy)
  })
  it('matches name, description, and author case-insensitively with trimming', () => {
    expect(selectCatalog(apps, ' ALPHA ').results.map((x) => x.manifest.metadata.id)).toEqual(['a'])
    expect(selectCatalog(apps, ' photo ').results.map((x) => x.manifest.metadata.id)).toEqual([
      'a',
      'c',
    ])
    expect(selectCatalog(apps, 'ACME').results.map((x) => x.manifest.metadata.id)).toEqual([
      'a',
      'c',
    ])
    expect(selectCatalog(apps, 'zzz').results).toEqual([])
  })
  it('never features when searching', () => {
    expect(selectCatalog(apps, 'alpha').featured).toBeUndefined()
  })
  it('filters by installed set and skips featuring', () => {
    const r = selectCatalog(apps, '', new Set(['b', 'c']))
    expect(r.featured).toBeUndefined()
    expect(r.results.map((x) => x.manifest.metadata.id)).toEqual(['b', 'c'])
  })
  it('treats an empty installed set as nothing installed', () => {
    const r = selectCatalog(apps, '', new Set<string>())
    expect(r).toEqual({ featured: undefined, results: [] })
  })
  it('combines installed filter with search', () => {
    const r = selectCatalog(apps, 'photo', new Set(['c']))
    expect(r.results.map((x) => x.manifest.metadata.id)).toEqual(['c'])
  })
})

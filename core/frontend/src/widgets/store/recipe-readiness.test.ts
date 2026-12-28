import { expect, it } from 'vitest'

import { validateRecipe } from '@/features/catalog-recipes'

import { observeVersion, reviewRecipe } from './recipe-readiness'
import { entry } from './store.test.fixtures'

const app = (id: string, dependencies: string[] = []) => ({
  id,
  dependencies,
  name: id,
  version: '1.0.0',
  upstream: 'Example',
  requirements: [],
})
const reader = app('reader', ['library', 'index'])
const library = app('library', ['db'])
const index = app('index', ['db'])
const db = app('db')
const result = validateRecipe({
  schemaVersion: 1,
  title: 'Example',
  description: 'Test',
  applications: [reader, library, index, db],
})
if ('error' in result) throw new Error(result.error)
const recipe = result.recipe
const packages = recipe.applications.map((a) => entry(a.id, a.name))

it('reviews shared dependencies once before their dependents and propagates missing prerequisites', () => {
  const rows = reviewRecipe(recipe, packages, packages.slice(0, 3))
  expect(rows.map((row) => row.app.id)).toEqual(['db', 'library', 'index', 'reader'])
  expect(rows.map((row) => row.pending)).toEqual([[], ['db'], ['db'], ['library', 'index']])
  expect(rows.every((row) => row.offered.kind === 'exact')).toBe(true)
  expect(
    reviewRecipe(recipe, undefined, packages).every(
      (row) => row.pending.length === 0 && row.offered.kind === 'unknown',
    ),
  ).toBe(true)
})

it('distinguishes unconfirmed, absent, ambiguous and different versions by ID', () => {
  const pkg = entry('db', 'Other name')
  expect(observeVersion(db, undefined).kind).toBe('unknown')
  expect(observeVersion(db, [entry('unrelated', 'db')]).kind).toBe('missing')
  expect(observeVersion(db, [pkg, pkg]).kind).toBe('ambiguous')
  expect(observeVersion(db, [pkg]).kind).toBe('exact')
  pkg.manifest.metadata.version = '1.0.0+local'
  expect(observeVersion(db, [pkg])).toEqual({ kind: 'different', version: '1.0.0+local' })
  expect(reviewRecipe(recipe, [pkg], packages)[0]?.local.kind).toBe('exact')
})

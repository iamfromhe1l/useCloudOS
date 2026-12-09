import { describe, expect, it } from 'vitest'

import { validateRecipe } from './recipe'

const one = {
  id: 'library',
  name: 'Library',
  version: '1.2.0',
  upstream: 'Example A',
  dependencies: [],
  requirements: ['Local storage'],
}
const two = {
  id: 'reader',
  name: 'Reader',
  version: '2.0.0',
  upstream: 'Example B',
  dependencies: ['library'],
  requirements: [],
}
const recipe = {
  schemaVersion: 1,
  title: 'Reading room',
  description: 'Example',
  applications: [one, two],
}

describe('catalog recipe metadata', () => {
  it('preserves the declared apps, versions, dependencies and requirements', () => {
    expect(validateRecipe(recipe)).toEqual({ recipe })
  })
  it.each([
    null,
    {},
    { ...recipe, schemaVersion: 2 },
    { ...recipe, title: '' },
    { ...recipe, applications: [] },
    { ...recipe, applications: [{ ...one, version: '' }] },
    { ...recipe, applications: [{ ...one, requirements: [''] }] },
    { ...recipe, applications: [one, one] },
    { ...recipe, applications: [{ ...two, dependencies: ['missing'] }] },
    { ...recipe, applications: [{ ...one, dependencies: ['library'] }] },
    { ...recipe, applications: [{ ...one, dependencies: ['reader'] }, two] },
    { ...recipe, applications: [one, { ...two, dependencies: ['library', 'library'] }] },
    { ...recipe, applications: [{ ...one, extra: 'unsupported' }] },
    { ...recipe, applications: Array.from({ length: 21 }, (_, i) => ({ ...one, id: 'app-' + i })) },
  ])('rejects invalid declarations %#', (input) => {
    expect(validateRecipe(input)).toHaveProperty('error')
  })
})

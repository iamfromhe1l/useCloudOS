import { describe, expect, it } from 'vitest'

import { type RecipeApplication, validateRecipe } from './recipe'

const one: RecipeApplication = {
  id: 'library',
  name: 'Library',
  version: '1.2.0',
  upstream: 'Example A',
  dependencies: [],
  requirements: ['Local storage'],
}
const two: RecipeApplication = {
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

describe('bounded recipe metadata', () => {
  it.each([
    ['title', 160],
    ['description', 512],
  ] as const)('accepts %s at its limit and rejects one more character', (field, max) => {
    expect(validateRecipe({ ...recipe, [field]: 'T'.repeat(max) })).toHaveProperty('recipe')
    expect(validateRecipe({ ...recipe, [field]: 'T'.repeat(max + 1) })).toHaveProperty('error')
  })

  it.each([
    ['name', 'N'.repeat(160)],
    ['upstream', 'U'.repeat(160)],
    ['id', 'a'.repeat(64)],
    ['version', '1.0.0-' + 'a'.repeat(58)],
  ] as const)('accepts %s at its limit and rejects one more character', (field, value) => {
    expect(
      validateRecipe({ ...recipe, applications: [{ ...one, [field]: value }] }),
    ).toHaveProperty('recipe')
    expect(
      validateRecipe({ ...recipe, applications: [{ ...one, [field]: value + 'a' }] }),
    ).toHaveProperty('error')
  })

  it('accepts 12 requirements at 240 characters and rejects excess count or length', () => {
    const requirements = Array.from({ length: 12 }, () => 'R'.repeat(240))
    expect(validateRecipe({ ...recipe, applications: [{ ...one, requirements }] })).toHaveProperty(
      'recipe',
    )
    expect(
      validateRecipe({
        ...recipe,
        applications: [{ ...one, requirements: [...requirements, 'Extra'] }],
      }),
    ).toHaveProperty('error')
    expect(
      validateRecipe({ ...recipe, applications: [{ ...one, requirements: ['R'.repeat(241)] }] }),
    ).toHaveProperty('error')
  })

  it('accepts all 20 apps and 19 distinct dependencies but rejects 20 or more dependencies', () => {
    const others = Array.from({ length: 19 }, (_, i) => ({ ...one, id: 'app-' + i }))
    const dependencies = others.map((app) => app.id)
    expect(
      validateRecipe({ ...recipe, applications: [...others, { ...two, dependencies }] }),
    ).toHaveProperty('recipe')
    expect(
      validateRecipe({
        ...recipe,
        applications: [...others, { ...two, dependencies: [...dependencies, two.id] }],
      }),
    ).toHaveProperty('error')
    expect(
      validateRecipe({
        ...recipe,
        applications: [...others, { ...two, dependencies: [...dependencies, 'extra', 'another'] }],
      }),
    ).toHaveProperty('error')
  })

  it('creates fresh normalized objects and lists', () => {
    const source = {
      ...recipe,
      applications: [
        { ...one, requirements: ['Local storage'] },
        { ...two, dependencies: ['library'] },
      ],
    }
    const result = validateRecipe(source)
    if (!('recipe' in result)) throw new Error(result.error)
    expect(result.recipe).not.toBe(source)
    expect(result.recipe.applications).not.toBe(source.applications)
    expect(result.recipe.applications[0]).not.toBe(source.applications[0])
    source.applications[0]!.requirements.push('Changed')
    source.applications[1]!.dependencies.push('Changed')
    expect(result.recipe.applications[0]?.requirements).toEqual(['Local storage'])
    expect(result.recipe.applications[1]?.dependencies).toEqual(['library'])
  })
})

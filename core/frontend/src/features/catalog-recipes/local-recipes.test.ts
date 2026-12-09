import { readFile } from 'node:fs/promises'

import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

import { localRecipes } from './local-recipes'
import { validateRecipe } from './recipe'

describe('curated local recipes', () => {
  it('references accepted first-party metadata, exact versions and no invented dependencies', async () => {
    expect(localRecipes.map((entry) => entry.id)).toEqual(['shared-files-recovery'])
    const result = validateRecipe(localRecipes[0]?.source)
    if (!('recipe' in result)) throw new Error(result.error)
    expect(result.recipe.applications.map((app) => app.id)).toEqual(['files', 'backup'])
    for (const app of result.recipe.applications) {
      const manifest = parse(
        await readFile(
          new URL('../../../../../apps/' + app.id + '/manifest/manifest.yaml', import.meta.url),
          'utf8',
        ),
      )
      expect(app.name).toBe(manifest.metadata.name)
      expect(app.version).toBe(manifest.metadata.version)
      expect(app.dependencies).toEqual([])
    }
  })
})

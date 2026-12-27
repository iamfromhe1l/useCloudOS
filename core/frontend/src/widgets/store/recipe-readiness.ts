import type { PackageMetadata } from '@usecloud/manifest'

import type { CatalogRecipe, RecipeApplication } from '@/features/catalog-recipes'

type Entry = { manifest: { metadata: { id: string; version: string } } }

export function observeVersion<T extends Entry>(app: RecipeApplication, entries?: readonly T[]) {
  if (!entries || !Array.isArray(entries)) return { kind: 'unknown' } as const
  const matching: T[] = entries.filter((entry) => entry.manifest.metadata.id === app.id)
  const [entry] = matching
  if (!entry) return { kind: 'missing' } as const
  if (matching.length > 1) return { kind: 'ambiguous' } as const
  const version = entry.manifest.metadata.version
  if (!version) return { kind: 'unknown' } as const
  return version === app.version
    ? ({ kind: 'exact', version, entry } as const)
    : ({ kind: 'different', version } as const)
}

// validateRecipe has already checked uniqueness, dependency membership and cycles.
export function reviewRecipe(
  recipe: CatalogRecipe,
  catalog?: readonly PackageMetadata[],
  installed?: readonly Entry[],
) {
  const byId = new Map(recipe.applications.map((app) => [app.id, app]))
  const ordered: RecipeApplication[] = []
  const seen = new Set<string>()
  function visit(app: RecipeApplication) {
    if (seen.has(app.id)) return
    seen.add(app.id)
    for (const id of app.dependencies) visit(byId.get(id)!)
    ordered.push(app)
  }
  recipe.applications.forEach(visit)
  const satisfied = new Set<string>()
  return ordered.map((app) => {
    const offered = observeVersion(app, catalog)
    const local = observeVersion(app, installed)
    const pending = app.dependencies.filter((id) => !satisfied.has(id))
    if (local.kind === 'exact' && !pending.length) satisfied.add(app.id)
    return { app, offered, local, pending }
  })
}

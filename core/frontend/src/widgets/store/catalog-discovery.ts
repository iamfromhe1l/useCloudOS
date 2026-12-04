export function selectCatalog<
  T extends {
    manifest: { metadata: { id: string; name: string; description: string; author: string } }
  },
>(
  apps: readonly T[],
  query: string,
  installedIds?: ReadonlySet<string>,
): { featured: T | undefined; results: T[] } {
  const q = query.trim().toLowerCase()
  const results = apps.filter((app) => {
    if (installedIds && !installedIds.has(app.manifest.metadata.id)) return false
    if (!q) return true
    const m = app.manifest.metadata
    return [m.name, m.description, m.author].some((f) => f.toLowerCase().includes(q))
  })
  const showFeatured = installedIds === undefined && !q && results.length > 0
  return {
    featured: showFeatured ? results[0] : undefined,
    results: showFeatured ? results.slice(1) : results,
  }
}

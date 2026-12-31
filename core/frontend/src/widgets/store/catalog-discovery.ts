import type { useCatalog } from '@/entities/application'

// Never treat an unidentified record as an empty catalog or a partial list.
export function catalogView(catalog: ReturnType<typeof useCatalog>) {
  const items = catalog.data?.applications
  const invalidCatalog =
    !!catalog.data &&
    (!Array.isArray(items) ||
      items.some(
        (item) =>
          typeof item?.manifest?.metadata?.id !== 'string' || !item.manifest.metadata.id.trim(),
      ))
  return {
    apps: !invalidCatalog && items ? items : [],
    failed: catalog.isError || invalidCatalog,
    available: !!catalog.data && !invalidCatalog,
  }
}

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

export function describeResultCount(count: number, query: string, installedOnly: boolean): string {
  const q = query.trim()
  if (q) return `${count} ${count === 1 ? 'result' : 'results'} for "${q}"`
  if (installedOnly) return `${count} installed ${count === 1 ? 'app' : 'apps'}`
  return `${count} ${count === 1 ? 'app' : 'apps'}`
}

// Zero matches still need a live announcement; the EmptyState is visible but not read out.
export function describeNoResults(query: string, installedOnly: boolean): string {
  const q = query.trim()
  if (q) return `No results for "${q}"`
  if (installedOnly) return 'No installed applications in the catalog'
  return 'No applications in the catalog'
}

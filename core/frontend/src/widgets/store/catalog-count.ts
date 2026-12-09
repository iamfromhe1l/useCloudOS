export function describeResultCount(count: number, query: string, installedOnly: boolean): string {
  const q = query.trim()
  if (q) return `${count} ${count === 1 ? 'result' : 'results'} for "${q}"`
  if (installedOnly) return `${count} installed ${count === 1 ? 'app' : 'apps'}`
  return `${count} ${count === 1 ? 'app' : 'apps'}`
}

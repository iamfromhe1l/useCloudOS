export function contentURL(path: string) {
  return '/api/apps/files/content?' + new URLSearchParams({ path })
}

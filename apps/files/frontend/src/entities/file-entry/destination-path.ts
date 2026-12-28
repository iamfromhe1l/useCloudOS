import type { FileEntry } from './queries'
export function parent(path: string) {
  return path.slice(0, Math.max(0, path.lastIndexOf('/')))
}

export function eligible(items: readonly FileEntry[]) {
  return (
    items.length > 0 &&
    items.every(
      (item) =>
        (item.kind === 'file' || item.kind === 'directory') &&
        parent(item.path) === parent(items[0]?.path ?? ''),
    )
  )
}

export function allowed(items: readonly FileEntry[], folder: string) {
  return (
    eligible(items) &&
    folder !== parent(items[0]?.path ?? '') &&
    !items.some((item) => folder === item.path || folder.startsWith(item.path + '/'))
  )
}

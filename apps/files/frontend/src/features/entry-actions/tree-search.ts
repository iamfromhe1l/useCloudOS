import { safeFolder } from './folder-usage'
import type { Target } from './match-folder'

export function validTerm(term: string) {
  return (
    !!term.trim() &&
    !/[\p{Cc}\p{Cs}\p{Cf}/\\]/u.test(term) &&
    new TextEncoder().encode(term).length <= 100
  )
}
export function treeResults(
  data: unknown,
  root: string,
  query: string,
): Target[] | 'incomplete' | 'unavailable' {
  if (
    !data ||
    typeof data !== 'object' ||
    Object.keys(data).length !== 4 ||
    !('root' in data) ||
    data.root !== root ||
    !('query' in data) ||
    data.query !== query ||
    !('hits' in data) ||
    !Array.isArray(data.hits) ||
    data.hits.length > 100 ||
    !('reason' in data)
  )
    return 'unavailable'
  if (data.reason !== '')
    return typeof data.reason === 'string' &&
      data.hits.length === 0 &&
      ['limit', 'unsupported', 'unavailable', 'timeout', 'changed'].includes(data.reason)
      ? 'incomplete'
      : 'unavailable'
  const seen = new Set<string>()
  for (const item of data.hits) {
    if (
      !item ||
      Object.keys(item).length !== 3 ||
      typeof item.path !== 'string' ||
      !item.path.startsWith(root + '/') ||
      !safeFolder(item.path, false) ||
      seen.has(item.path) ||
      !Number.isSafeInteger(item.size) ||
      item.size < 0 ||
      !(item.kind === 'file' || (item.kind === 'directory' && item.size === 0))
    )
      return 'unavailable'
    seen.add(item.path)
  }
  return data.hits as Target[]
}

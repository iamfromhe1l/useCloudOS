import { safeFolder } from './folder-usage'
import type { Target } from './match-folder'

export function validTerm(term: string) {
  return (
    !!term.trim() &&
    !/[\p{Cc}\p{Cs}\p{Cf}/\\]/u.test(term) &&
    new TextEncoder().encode(term).length <= 100
  )
}
// Go sorts by UTF-8 bytes. JS string ordering differs for supplementary planes.
function increasing(a: Uint8Array, b: Uint8Array) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] !== b[i]) return a[i]! < b[i]!
  }
  return a.length < b.length
}

function possibleMatch(path: string, query: string) {
  const name = path.slice(path.lastIndexOf('/') + 1)
  // Avoid rejecting a valid server match due to context-sensitive Unicode
  // lowercasing or different Unicode versions. Core checks every basename.
  return /[^\p{ASCII}]/u.test(name + query) || name.toLowerCase().includes(query.toLowerCase())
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
  const encoder = new TextEncoder()
  let previous: Uint8Array | undefined
  let budget = 32 * 1024
  for (const item of data.hits) {
    if (
      !item ||
      Object.keys(item).length !== 3 ||
      typeof item.path !== 'string' ||
      !item.path.startsWith(root + '/') ||
      !safeFolder(item.path, false) ||
      !possibleMatch(item.path, query) ||
      !Number.isSafeInteger(item.size) ||
      item.size < 0 ||
      !(item.kind === 'file' || (item.kind === 'directory' && item.size === 0))
    )
      return 'unavailable'
    const bytes = encoder.encode(item.path)
    budget -= bytes.length
    if (budget < 0 || (previous && !increasing(previous, bytes))) return 'unavailable'
    previous = bytes
  }
  return data.hits as Target[]
}

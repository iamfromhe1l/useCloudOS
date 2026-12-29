import { readFolderReport } from './folder-report'
import { safeFolder } from './folder-usage'

const reasons = ['limit', 'changed', 'unsupported', 'unavailable'] as const
type Matches = {
  files: number
  duplicateBytes: number
  groups: { size: number; paths: string[] }[]
}
export type MatchResult =
  Matches | (typeof reasons)[number] | 'denied' | 'busy' | 'timeout' | 'cancelled'

function fields(value: unknown, names: string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === names.length &&
    names.every((key) => Object.hasOwn(value, key))
  )
}
function count(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
}

export function decodeMatches(data: unknown, path: string, hidden: boolean): MatchResult {
  if (!safeFolder(path, hidden)) return 'unavailable'
  if (
    fields(data, ['path', 'hidden', 'complete', 'reason']) &&
    data.path === path &&
    data.hidden === hidden &&
    data.complete === false
  )
    return reasons.find((r) => r === data.reason) ?? 'unavailable'
  if (
    !fields(data, ['path', 'hidden', 'complete', 'totals']) ||
    data.path !== path ||
    data.hidden !== hidden ||
    data.complete !== true
  )
    return 'unavailable'
  const t = data.totals
  if (
    !fields(t, ['files', 'duplicateBytes', 'groups']) ||
    !count(t.files) ||
    t.files > 1000 ||
    !count(t.duplicateBytes) ||
    !Array.isArray(t.groups) ||
    t.groups.length > 50
  )
    return 'unavailable'
  const groups: Matches['groups'] = []
  const seen = new Set<string>()
  let read = 0
  let repeated = 0
  for (const group of t.groups) {
    if (
      !fields(group, ['size', 'paths']) ||
      !count(group.size) ||
      !group.size ||
      !Array.isArray(group.paths) ||
      group.paths.length < 2 ||
      seen.size + group.paths.length > t.files
    )
      return 'unavailable'
    read += group.size * group.paths.length
    if (read > 128 * 1024 * 1024) return 'unavailable'
    repeated += group.size * (group.paths.length - 1)
    const paths: string[] = []
    for (const child of group.paths) {
      if (
        typeof child !== 'string' ||
        !child.startsWith(path + '/') ||
        !safeFolder(child, hidden) ||
        child.slice(path.length + 1).split('/').length > 33 ||
        seen.has(child)
      )
        return 'unavailable'
      seen.add(child)
      paths.push(child)
    }
    groups.push({ size: group.size, paths })
  }
  // A file cannot also be an ancestor of another returned file.
  for (const child of seen) {
    for (let i = child.indexOf('/', path.length + 1); i >= 0; i = child.indexOf('/', i + 1)) {
      if (seen.has(child.slice(0, i))) return 'unavailable'
    }
  }
  return t.duplicateBytes === repeated
    ? { files: t.files, duplicateBytes: repeated, groups }
    : 'unavailable'
}

export async function findMatches(
  path: string,
  hidden: boolean,
  cancel: AbortSignal,
): Promise<MatchResult> {
  if (!safeFolder(path, hidden)) return 'unavailable'
  const query = new URLSearchParams({ path, hidden: hidden ? '1' : '0' })
  return readFolderReport('duplicate-insights', query, cancel, (data) =>
    decodeMatches(data, path, hidden),
  )
}

import type { ContainerSummary } from '@/entities/container'

export type ContainerStateFilter = 'all' | 'running' | 'stopped' | 'other'
export type ContainerSortMode = 'default' | 'name' | 'status'

export interface ContainerDiscovery {
  query: string
  filter: ContainerStateFilter
  sort: ContainerSortMode
}

// Route state carried between the list and the details view. `focus` is the
// container id the user activated, so returning can restore focus to it.
export interface ContainerNavigationState {
  discovery?: ContainerDiscovery
  focus?: string
}

export const defaultDiscovery: ContainerDiscovery = {
  query: '',
  filter: 'all',
  sort: 'default',
}

const stateFilters: ContainerStateFilter[] = ['all', 'running', 'stopped', 'other']
const sortModes: ContainerSortMode[] = ['default', 'name', 'status']

// Discovery conditions live in the list route's own search so browser
// Back/Forward, deep links and remounts all restore them. Only non-default
// values are written, keeping the URL clean.
const queryParam = 'query'
const filterParam = 'filter'
const sortParam = 'sort'

export function discoveryToSearchParams(conditions: ContainerDiscovery): URLSearchParams {
  const params = new URLSearchParams()
  if (conditions.query !== '') params.set(queryParam, conditions.query)
  if (conditions.filter !== 'all') params.set(filterParam, conditions.filter)
  if (conditions.sort !== 'default') params.set(sortParam, conditions.sort)
  return params
}

export function discoveryFromSearchParams(params: URLSearchParams): ContainerDiscovery {
  const filter = params.get(filterParam)
  const sort = params.get(sortParam)
  return {
    query: params.get(queryParam) ?? '',
    filter:
      filter && stateFilters.includes(filter as ContainerStateFilter)
        ? (filter as ContainerStateFilter)
        : 'all',
    sort:
      sort && sortModes.includes(sort as ContainerSortMode)
        ? (sort as ContainerSortMode)
        : 'default',
  }
}

// True when the search carries at least one discovery param. The detail route
// uses this to tell "conditions travel in the URL" apart from an unrelated
// search (e.g. ?tab=logs), so the Back control can prefer the URL over the
// transient history state.
export function hasDiscoveryParams(params: URLSearchParams): boolean {
  return params.has(queryParam) || params.has(filterParam) || params.has(sortParam)
}

// History state can be replayed or hand-edited, so it is validated before use.
export function isContainerDiscovery(value: unknown): value is ContainerDiscovery {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.query === 'string' &&
    typeof candidate.filter === 'string' &&
    stateFilters.includes(candidate.filter as ContainerStateFilter) &&
    typeof candidate.sort === 'string' &&
    sortModes.includes(candidate.sort as ContainerSortMode)
  )
}

export function readContainerNavigationState(value: unknown): ContainerNavigationState | null {
  if (typeof value !== 'object' || value === null) return null
  const candidate = value as Record<string, unknown>
  const discovery = isContainerDiscovery(candidate.discovery) ? candidate.discovery : undefined
  const focus = typeof candidate.focus === 'string' ? candidate.focus : undefined
  if (!discovery && focus === undefined) return null
  return { discovery, focus }
}

// Lifecycle rank for status sorting: active states first, then transitional,
// then stopped, then dead. States outside the project model (e.g. unknown)
// sort last. Ties fall back to name and id so the order is deterministic.
const stateRank: Record<string, number> = {
  running: 0,
  paused: 1,
  restarting: 2,
  created: 3,
  removing: 4,
  exited: 5,
  dead: 6,
}
const unknownRank = 7

export function displayName(container: ContainerSummary) {
  return container.name || container.id.slice(0, 12)
}

function matchesQuery(container: ContainerSummary, query: string) {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return (
    displayName(container).toLowerCase().includes(needle) ||
    container.image.toLowerCase().includes(needle)
  )
}

function matchesFilter(container: ContainerSummary, filter: ContainerStateFilter) {
  switch (filter) {
    case 'all':
      return true
    case 'running':
      return container.state === 'running'
    case 'stopped':
      return container.state === 'exited'
    default:
      return container.state !== 'running' && container.state !== 'exited'
  }
}

function compareByName(a: ContainerSummary, b: ContainerSummary) {
  const left = displayName(a).toLowerCase()
  const right = displayName(b).toLowerCase()
  if (left !== right) return left < right ? -1 : 1
  if (a.id === b.id) return 0
  return a.id < b.id ? -1 : 1
}

function compareByStatus(a: ContainerSummary, b: ContainerSummary) {
  const left = stateRank[a.state] ?? unknownRank
  const right = stateRank[b.state] ?? unknownRank
  if (left !== right) return left - right
  return compareByName(a, b)
}

export function discoverContainers(
  containers: ContainerSummary[],
  discovery: ContainerDiscovery,
): ContainerSummary[] {
  const visible = containers.filter(
    (container) =>
      matchesQuery(container, discovery.query) && matchesFilter(container, discovery.filter),
  )
  if (discovery.sort === 'name') return [...visible].sort(compareByName)
  if (discovery.sort === 'status') return [...visible].sort(compareByStatus)
  return visible
}

export function hasDiscoveryConditions(discovery: ContainerDiscovery) {
  return discovery.query.trim() !== '' || discovery.filter !== 'all' || discovery.sort !== 'default'
}

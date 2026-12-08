import type { ContainerSummary } from '@/entities/container'

export type ContainerStateFilter = 'all' | 'running' | 'stopped' | 'other'
export type ContainerSortMode = 'default' | 'name' | 'status'

export interface ContainerDiscovery {
  query: string
  filter: ContainerStateFilter
  sort: ContainerSortMode
}

export const defaultDiscovery: ContainerDiscovery = {
  query: '',
  filter: 'all',
  sort: 'default',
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

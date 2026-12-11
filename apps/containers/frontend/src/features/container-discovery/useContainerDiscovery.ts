import { useMemo } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'

import type { ContainerSummary } from '@/entities/container'

import {
  type ContainerDiscovery,
  type ContainerSortMode,
  type ContainerStateFilter,
  discoverContainers,
  discoveryFromSearchParams,
  discoveryToSearchParams,
  hasDiscoveryConditions,
} from './discovery'

// Conditions are derived from the route's search params and written back with
// replace, so the list's own history entry always carries them and browser
// Back/Forward restores the exact conditions instead of resetting them.
export function useContainerDiscovery(containers: ContainerSummary[]) {
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const conditions = useMemo(() => discoveryFromSearchParams(searchParams), [searchParams])
  const visible = useMemo(
    () => discoverContainers(containers, conditions),
    [containers, conditions],
  )

  const update = (patch: Partial<ContainerDiscovery>) => {
    const next = new URLSearchParams(searchParams)
    const updated = discoveryToSearchParams({ ...conditions, ...patch })
    for (const key of ['query', 'filter', 'sort']) {
      const value = updated.get(key)
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setSearchParams(next, {
      replace: true,
      state: { ...location.state, discovery: { ...conditions, ...patch } },
    })
  }
  const setQuery = (query: string) => update({ query })
  const setFilter = (filter: ContainerStateFilter) => update({ filter })
  const setSort = (sort: ContainerSortMode) => update({ sort })
  const reset = () => update({ query: '', filter: 'all', sort: 'default' })

  return {
    conditions,
    visible,
    hasConditions: hasDiscoveryConditions(conditions),
    setQuery,
    setFilter,
    setSort,
    reset,
  }
}

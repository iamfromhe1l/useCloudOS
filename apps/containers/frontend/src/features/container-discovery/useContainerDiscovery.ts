import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'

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
  const [searchParams, setSearchParams] = useSearchParams()
  const conditions = useMemo(() => discoveryFromSearchParams(searchParams), [searchParams])
  const visible = useMemo(
    () => discoverContainers(containers, conditions),
    [containers, conditions],
  )

  const update = (patch: Partial<ContainerDiscovery>) => {
    setSearchParams(discoveryToSearchParams({ ...conditions, ...patch }), { replace: true })
  }
  const setQuery = (query: string) => update({ query })
  const setFilter = (filter: ContainerStateFilter) => update({ filter })
  const setSort = (sort: ContainerSortMode) => update({ sort })
  const reset = () => setSearchParams(new URLSearchParams(), { replace: true })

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

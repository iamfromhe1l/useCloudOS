import { useMemo, useState } from 'react'

import type { ContainerSummary } from '@/entities/container'

import {
  type ContainerDiscovery,
  type ContainerSortMode,
  type ContainerStateFilter,
  defaultDiscovery,
  discoverContainers,
  hasDiscoveryConditions,
} from './discovery'

export function useContainerDiscovery(
  containers: ContainerSummary[],
  initial?: ContainerDiscovery,
) {
  const [conditions, setConditions] = useState<ContainerDiscovery>(initial ?? defaultDiscovery)
  const visible = useMemo(
    () => discoverContainers(containers, conditions),
    [containers, conditions],
  )
  const setQuery = (query: string) => setConditions((current) => ({ ...current, query }))
  const setFilter = (filter: ContainerStateFilter) =>
    setConditions((current) => ({ ...current, filter }))
  const setSort = (sort: ContainerSortMode) => setConditions((current) => ({ ...current, sort }))
  const reset = () => setConditions(defaultDiscovery)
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

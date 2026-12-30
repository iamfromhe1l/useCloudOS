import { useQuery } from '@tanstack/react-query'
import { useCallback, useState } from 'react'

import { familyApi, type FamilyFilter } from '@/shared/api/family'

import { viewState } from './family-query-state'
import { entrySummary } from './family-view-adapter'

const initialFilter: FamilyFilter = { q: '', sort: 'name' }
const pageSize = 100

export function useFolderEntries(folder: string | undefined, path: string, enabled: boolean) {
  const [filter, setFilter] = useState(initialFilter)
  const [offset, setOffset] = useState(0)
  const entries = useQuery({
    queryKey: ['family', 'entries', folder, path, offset, filter],
    queryFn: ({ signal }) => familyApi.entries(folder!, path, offset, pageSize, signal, filter),
    enabled: !!folder && enabled,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  })
  const page = entries.isSuccess && entries.fetchStatus === 'idle' ? entries.data : undefined
  const results = viewState(
    entries,
    (value) =>
      value.entries.map((entry) => ({
        ...entrySummary(entry),
        size: filter.sort === 'size' && entry.kind === 'file' ? entry.size : undefined,
        modifiedAt: filter.sort === 'modified' ? entry.modifiedAt : undefined,
      })),
    'The current folder contents are unavailable. Try again.',
  )
  const navigate = useCallback((nextPage?: number) => {
    if (nextPage === undefined) setFilter(initialFilter)
    setOffset(nextPage ?? 0)
  }, [])
  const apply = (next: FamilyFilter) => {
    setOffset(0)
    if (!offset && next.q === filter.q && next.sort === filter.sort) void entries.refetch()
    else setFilter(next)
  }
  return { entries, page, results, filter, apply, navigate }
}

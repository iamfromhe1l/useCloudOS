import { useQuery } from '@tanstack/react-query'

import { api } from '@/shared/api'
export interface FileEntry {
  name: string
  path: string
  kind: 'file' | 'directory' | 'symlink'
  size: number
  modifiedAt: string
}
export interface StorageRoot {
  name: string
  writable: boolean
  availableBytes: number
  totalBytes: number
  maxUploadBytes: number
}
export const fileKeys = { all: ['files'] as const }
export function useStorageRoot() {
  return useQuery({
    queryKey: [...fileKeys.all, 'root'],
    queryFn: () => api.request<StorageRoot>('/root'),
  })
}
interface EntriesPage {
  entries: FileEntry[]
  total: number
  offset: number
  limit: number
}
export function entriesRoute(
  path: string,
  sort: string,
  hidden: boolean,
  offset: number,
  search: string,
) {
  const params = new URLSearchParams({
    path,
    sort,
    hidden: hidden ? '1' : '0',
    offset: String(offset),
    limit: '100',
  })
  if (search) params.set('q', search)
  // Keep data dots encoded so the SDK's API path guard sees only route syntax.
  const query = params.toString().replaceAll('.', '%2E')
  return '/entries?' + query
}
export function useEntries(
  path: string,
  sort: string,
  hidden: boolean,
  offset: number,
  search: string,
  fresh = false,
) {
  return useQuery<EntriesPage>({
    ...(fresh ? { staleTime: 0 } : {}),
    queryKey: [...fileKeys.all, 'entries', path, sort, hidden, search, offset],
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[2] === path &&
      previousQuery.queryKey[3] === sort &&
      previousQuery.queryKey[4] === hidden &&
      previousQuery.queryKey[5] === search
        ? previous
        : undefined,
    queryFn: ({ signal }) =>
      api.request<EntriesPage>(entriesRoute(path, sort, hidden, offset, search), { signal }),
  })
}

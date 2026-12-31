import type { UseQueryResult } from '@tanstack/react-query'

import type { FamilyFolderList } from '@/shared/api/family'

import { distinctLabels, folderSummary, receivedFolders } from './family-view-adapter'
import type { FamilySection } from './types'
import type { ViewState } from './types'

export function confirmed<T>(query: UseQueryResult<T>) {
  return query.isSuccess && query.fetchStatus === 'idle'
}

export function viewState<T, R>(
  query: UseQueryResult<T>,
  project: (data: T) => R,
  message: string,
): ViewState<R> {
  if (query.isError || query.fetchStatus === 'paused') return { status: 'error', message }
  if (query.isSuccess && query.fetchStatus === 'idle')
    return { status: 'ready', value: project(query.data) }
  return { status: 'loading' }
}

export function folderList(
  folders: UseQueryResult<FamilyFolderList>,
  section: FamilySection,
  unavailable: string,
) {
  const roster = viewState(
    folders,
    (value) =>
      section === 'mine'
        ? distinctLabels(value.myFolders).flatMap((folder) => folderSummary(folder) ?? [])
        : receivedFolders(value?.sharedWithMe),
    unavailable,
  )
  return roster.status !== 'ready'
    ? roster
    : roster.value
      ? { status: 'ready' as const, value: roster.value }
      : { status: 'error' as const, message: unavailable }
}

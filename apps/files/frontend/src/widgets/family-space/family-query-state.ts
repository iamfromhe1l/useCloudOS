import type { UseQueryResult } from '@tanstack/react-query'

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

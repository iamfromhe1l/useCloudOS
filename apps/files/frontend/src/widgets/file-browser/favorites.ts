import { ApiError } from '@usecloud/app-sdk'

export const favoriteLimit = 8

export function pinFolder(paths: string[], path: string) {
  if (!path || paths.includes(path) || paths.length >= favoriteLimit) return paths
  return [...paths, path]
}

type Read = { isSuccess: boolean; fetchStatus: string; isPlaceholderData: boolean; error: unknown }

export function favoriteStatus(root: Read, entries: Read) {
  for (const query of [root, entries]) {
    if (query.fetchStatus === 'paused') return 'Offline · not verified'
    if (query.fetchStatus !== 'idle') return 'Checking folder…'
    if (query.error instanceof ApiError) {
      if (query.error.status === 403) return 'Access denied'
      if (query === entries && query.error.status === 404) return 'Folder not found'
    }
    if (!query.isSuccess || query.isPlaceholderData) return 'Folder not verified'
  }
  return null
}

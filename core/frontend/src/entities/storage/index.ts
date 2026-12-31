import { useQuery } from '@tanstack/react-query'

import { request } from '@/shared/api'

import type { FilesystemsResponse } from './types'
export type { Filesystem, FilesystemsResponse } from './types'
const filesystems = '/api/v1/storage/filesystems'
export function readFilesystems(signal: AbortSignal) {
  return request<FilesystemsResponse>(filesystems, { cache: 'no-store', signal })
}

export const useFilesystems = () =>
  useQuery({
    queryKey: ['storage', 'filesystems'],
    queryFn: () => request<FilesystemsResponse>(filesystems),
  })
export { type ActivityRow, measureActivity } from './activity'
export { backingPaths } from './backing'
export { type Inventory, type StorageDevice, useStorageDevices } from './devices'
export { readDiskHealth } from './health'
export { measurePackages } from './packageSpace'
export { placement } from './placement'
export { deviceLinks } from './topology'

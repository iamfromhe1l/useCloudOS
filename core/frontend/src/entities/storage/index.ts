import { useQuery } from '@tanstack/react-query'

import { request } from '@/shared/api'

import type { FilesystemsResponse } from './types'
export type { Filesystem, FilesystemsResponse } from './types'
export const useFilesystems = () =>
  useQuery({
    queryKey: ['storage', 'filesystems'],
    queryFn: () => request<FilesystemsResponse>('/api/v1/storage/filesystems'),
  })
export { type ActivityRow, measureActivity } from './activity'
export { backingPaths } from './backing'
export { type Inventory, type StorageDevice, useStorageDevices } from './devices'
export { readDiskHealth } from './health'
export { placement } from './placement'
export { deviceLinks } from './topology'

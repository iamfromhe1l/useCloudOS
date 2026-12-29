import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'

import { ApiError, request } from '@/shared/api'

import type { Filesystem } from './types'

export interface StorageDevice {
  name: string
  kind: 'disk' | 'partition' | 'virtual' | 'unknown'
  parent?: string
  size_bytes?: number
  model?: string
  transport?: string
  removable?: boolean
  mount: 'unknown' | 'mixed' | 'not-observed' | 'read-only' | 'read-write'
  system_mount?: boolean
  data_mount?: boolean
}

export interface Inventory {
  backing?: Record<string, string[]>
  root_mount_relation?: Filesystem['root_mount_relation']
  partial: boolean
  truncated: boolean
  devices: StorageDevice[]
}

function validDevice(d: StorageDevice) {
  return (
    d &&
    typeof d.name === 'string' &&
    /^[a-zA-Z0-9][a-zA-Z0-9_.+-]{0,62}$/.test(d.name) &&
    ['disk', 'partition', 'virtual', 'unknown'].includes(d.kind) &&
    typeof d.kind === 'string' &&
    typeof d.mount === 'string' &&
    ['unknown', 'mixed', 'not-observed', 'read-only', 'read-write'].includes(d.mount) &&
    [d.parent, d.model, d.transport].every(
      (v) => v === undefined || (typeof v === 'string' && v.length <= 96),
    ) &&
    [d.removable, d.system_mount, d.data_mount].every(
      (v) => v === undefined || typeof v === 'boolean',
    ) &&
    (d.size_bytes === undefined || (Number.isSafeInteger(d.size_bytes) && d.size_bytes >= 0))
  )
}

export function useStorageDevices(adminId: string) {
  const client = useQueryClient()
  const generation = useRef(0)
  const queryKey = ['storage', 'devices', adminId]
  const query = useQuery({
    queryKey,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      // Replace cached rows on revocation so even a later failed retry cannot reveal them.
      const data = await request<Inventory>('/api/v1/storage/devices', { signal }).catch(
        (error: unknown) => {
          if (error instanceof ApiError && [401, 403].includes(error.status)) return false as const
          throw error
        },
      )
      if (data === false) return { denied: true as const }

      if (!validInventory(data)) throw new Error('Invalid device reading')
      return { denied: false as const, inventory: data, generation: ++generation.current }
    },
  })
  // Only store inventory. The observation itself belongs to the open check panel.
  function replaceInventory(inventory: Inventory) {
    const snapshot = client.getQueryState<typeof query.data>(queryKey)
    if (
      !snapshot?.data ||
      snapshot.data.denied ||
      snapshot.data !== query.data ||
      snapshot.fetchStatus !== 'idle' ||
      snapshot.status !== 'success'
    )
      return false
    client.setQueryData(queryKey, { ...snapshot.data, inventory })
    return true
  }
  return { ...query, replaceInventory, deny: () => client.setQueryData(queryKey, { denied: true }) }
}

export function validInventory(data: Partial<Inventory>) {
  return (
    typeof data?.partial === 'boolean' &&
    typeof data.truncated === 'boolean' &&
    (!data.truncated || data.partial) &&
    Array.isArray(data.devices) &&
    data.devices.length <= 128 &&
    data.devices.every(validDevice) &&
    new Set(data.devices.map((d) => d.name)).size === data.devices.length
  )
}

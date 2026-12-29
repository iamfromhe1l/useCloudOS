import { permissionMetadata } from '@usecloud/manifest'

import type { InstalledApplication } from '@/entities/application'

export type Permission = InstalledApplication['manifest']['permissions'][number]

export function validList(value: unknown): value is Permission[] {
  return (
    Array.isArray(value) &&
    value.every((id) => typeof id === 'string' && Object.hasOwn(permissionMetadata, id)) &&
    new Set(value).size === value.length
  )
}

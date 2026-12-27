import { request } from '@/shared/api'

import type { FamilyAccount } from './FamilySettings'

const membersPath = '/api/v1/family/members'

export function getFamilyAccounts(signal?: AbortSignal) {
  return request<{ accounts: FamilyAccount[] }>(membersPath, { signal, cache: 'no-store' })
}

export function changeFamilyMembership(accountId: string, member: boolean) {
  return request<void>(membersPath + '/' + encodeURIComponent(accountId), {
    method: member ? 'PUT' : 'DELETE',
  })
}

import { onlineManager, useQuery } from '@tanstack/react-query'
import { useLayoutEffect } from 'react'

import { familyApi } from '@/shared/api/family'

import { confirmed } from './family-query-state'
import { confirmSharingChange, sharingSummary } from './family-view-adapter'
import type { FamilyFolderSummary, FamilyFolderView, SharedAccess } from './types'
import type { useFamilyOperations } from './use-family-operations'

export function useFolderSharing(
  selected: FamilyFolderSummary | undefined,
  operations: ReturnType<typeof useFamilyOperations>,
) {
  const { shareSuccess, clearShareSuccess, clearShareNotice, runSharing } = operations
  const members = useQuery({
    queryKey: ['family', 'members'],
    queryFn: ({ signal }) => familyApi.members(signal),
    enabled: !!selected?.canShare,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  })
  const grants = useQuery({
    queryKey: ['family', 'grants', selected?.id],
    queryFn: ({ signal }) => familyApi.grants(selected!.id, signal),
    enabled: !!selected?.canShare,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  })
  const sharing: FamilyFolderView['sharing'] = !selected?.canShare
    ? undefined
    : members.isError ||
        grants.isError ||
        members.fetchStatus === 'paused' ||
        grants.fetchStatus === 'paused'
      ? { status: 'error', message: 'The current sharing list or member picker is unavailable.' }
      : members.isSuccess &&
          members.fetchStatus === 'idle' &&
          grants.isSuccess &&
          grants.fetchStatus === 'idle'
        ? { status: 'ready', value: sharingSummary(members.data.members, grants.data.grants) }
        : { status: 'loading' }
  const sharingConfirmation =
    shareSuccess &&
    selected?.id === shareSuccess.folderId &&
    selected.name === shareSuccess.folderName &&
    sharing?.status === 'ready' &&
    grants.data
      ? confirmSharingChange(
          sharing.value.members,
          grants.data.grants,
          shareSuccess.member,
          shareSuccess.access,
        )
      : undefined
  useLayoutEffect(() => {
    if (shareSuccess && sharing?.status === 'ready' && !sharingConfirmation) {
      clearShareSuccess()
    }
  }, [shareSuccess, sharing?.status, sharingConfirmation, clearShareSuccess])
  const updateShare = (member: string, access?: SharedAccess) => {
    if (
      !selected?.canShare ||
      sharing?.status !== 'ready' ||
      !sharing.value.members.some((item) => item.id === member)
    )
      return
    void runSharing(
      () =>
        access
          ? familyApi.setGrant(selected.id, member, access)
          : familyApi.revokeGrant(selected.id, member),
      async () => {
        if (!onlineManager.isOnline()) return undefined
        const [currentMembers, currentGrants] = await Promise.all([
          members.refetch(),
          grants.refetch(),
        ])
        if (!confirmed(currentMembers) || !confirmed(currentGrants)) return undefined
        const message = confirmSharingChange(
          currentMembers.data!.members,
          currentGrants.data!.grants,
          member,
          access,
        )
        return message
          ? { folderId: selected.id, folderName: selected.name, member, access }
          : undefined
      },
    )
  }
  const retrySharing = () => {
    clearShareNotice()
    void members.refetch()
    void grants.refetch()
  }
  return { sharing, sharingConfirmation, updateShare, retrySharing }
}

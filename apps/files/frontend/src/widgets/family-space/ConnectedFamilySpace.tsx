import { onlineManager, useQuery } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useState } from 'react'

import { familyApi, familyAttachmentURL } from '@/shared/api/family'

import { confirmed, viewState } from './family-query-state'
import {
  confirmSharingChange,
  entrySummary,
  folderSummary,
  sharingSummary,
} from './family-view-adapter'
import { FamilySpace } from './FamilySpace'
import type { FamilyEntry, FamilyFolderView, FamilySection, SharedAccess } from './types'
import { useFamilyOperations } from './use-family-operations'

const pageSize = 100
const unavailable = 'Current family folder information is unavailable. Try again.'

export function ConnectedFamilySpace({
  section,
  onPendingChange,
}: {
  section: FamilySection
  onPendingChange?: (pending: boolean) => void
}) {
  const [folderId, setFolderId] = useState<string>()
  const [path, setPath] = useState('')
  const [offset, setOffset] = useState(0)
  const {
    contentChange,
    sharePending,
    shareError,
    shareSuccess,
    reset,
    runContent,
    runSharing,
    clearShareNotice,
    clearShareSuccess,
  } = useFamilyOperations(onPendingChange)
  const folders = useQuery({
    queryKey: ['family', 'folders'],
    queryFn: ({ signal }) => familyApi.folders(signal),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  })
  const list = viewState(
    folders,
    (value) =>
      (section === 'mine' ? value.myFolders : value.sharedWithMe).flatMap(
        (folder) => folderSummary(folder) ?? [],
      ),
    unavailable,
  )
  const selected =
    list.status === 'ready' ? list.value.find((item) => item.id === folderId) : undefined
  const entries = useQuery({
    queryKey: ['family', 'entries', selected?.id, path, offset],
    queryFn: ({ signal }) => familyApi.entries(selected!.id, path, offset, pageSize, signal),
    enabled: !!selected,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  })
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
    shareSuccess && sharing?.status === 'ready' && grants.data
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
  const page = entries.isSuccess && entries.fetchStatus === 'idle' ? entries.data : undefined
  const folderView: FamilyFolderView | undefined = selected
    ? {
        folder: selected,
        path,
        entries: viewState(
          entries,
          (value) => value.entries.map(entrySummary),
          'The current folder contents are unavailable. Try again.',
        ),
        page: page ? { total: page.total, offset: page.offset, limit: page.limit } : undefined,
        sharing,
      }
    : undefined
  const move = (id: string | undefined, nextPath = '', nextOffset = 0) => {
    setFolderId(id)
    setPath(nextPath)
    setOffset(nextOffset)
    reset()
  }
  useEffect(() => {
    if (folderId && list.status === 'ready' && !selected) {
      setFolderId(undefined)
      setPath('')
      setOffset(0)
      reset('The selected folder is no longer listed in the confirmed response.')
    }
  }, [folderId, list.status, selected, reset])
  const add = (name: string, file?: File) => {
    if (!selected?.canAdd || !confirmed(entries)) return
    const destination = path ? path + '/' + name : name
    void runContent(
      () =>
        file
          ? familyApi.uploadNew(selected.id, destination, file)
          : familyApi.createDirectory(selected.id, destination),
      entries.refetch,
      file ? 'New file confirmed.' : 'New folder confirmed.',
    )
  }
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
        return message ? { member, access } : undefined
      },
    )
  }
  const attachment = (entry: FamilyEntry) => {
    if (
      !selected ||
      !confirmed(entries) ||
      entry.kind !== 'file' ||
      !entries.data?.entries.some((item) => item.path === entry.path)
    )
      return
    const link = document.createElement('a')
    link.href = familyAttachmentURL(selected.id, entry.path)
    // The supported response is an attachment only; keep navigation in Files.
    link.download = entry.name
    link.click()
  }
  const retrySharing = () => {
    clearShareNotice()
    void members.refetch()
    void grants.refetch()
  }
  const busy = contentChange.status === 'pending' || sharePending
  return (
    <FamilySpace
      section={section}
      hideSectionSelector
      folders={list}
      selected={folderView}
      canCreatePersonal={section === 'mine' && list.status === 'ready'}
      contentChange={contentChange}
      changePending={sharePending}
      changeError={shareError}
      changeSuccess={sharingConfirmation}
      onSectionChange={() => {
        /* owned by the Files area navigation */
      }}
      onOpen={(id) => {
        if (!busy && list.status === 'ready') move(id)
      }}
      onBack={() => {
        if (!busy) move(undefined)
      }}
      onOpenDirectory={(entry) => {
        if (!busy && selected && confirmed(entries)) move(selected.id, entry.path)
      }}
      onUp={() => {
        if (!busy && selected) move(selected.id, path.split('/').slice(0, -1).join('/'))
      }}
      onPageChange={(next) => {
        if (!busy && selected) move(selected.id, path, next)
      }}
      onCreatePersonal={(name) => {
        if (section === 'mine' && list.status === 'ready' && !folderId)
          void runContent(
            () => familyApi.createFolder(name),
            folders.refetch,
            'Personal folder confirmed.',
          )
      }}
      onCreateDirectory={add}
      onUpload={(file) => add(file.name, file)}
      onDownload={attachment}
      onRetryFolders={() => {
        void folders.refetch()
      }}
      onRetryEntries={() => {
        void entries.refetch()
      }}
      onRetrySharing={retrySharing}
      onSaveSharing={(member, access) => {
        void updateShare(member, access)
      }}
      onRemoveSharing={(member) => {
        void updateShare(member)
      }}
    />
  )
}

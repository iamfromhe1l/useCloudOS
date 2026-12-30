import { useQuery } from '@tanstack/react-query'
import { ApiError } from '@usecloud/app-sdk'
import { ErrorState, PillButton } from '@usecloud/ui'
import { useEffect, useRef, useState } from 'react'

import { familyApi, familyAttachmentURL } from '@/shared/api/family'

import { confirmed, viewState } from './family-query-state'
import { distinctLabels, folderSummary } from './family-view-adapter'
import { FamilySharingPanel } from './FamilySharingPanel'
import { FamilySpace } from './FamilySpace'
import { FolderDiscovery } from './FolderDiscovery'
import { SharedByMe } from './SharedByMe'
import type { FamilyEntry, FamilyFolderView, FamilySection } from './types'
import { useFamilyOperations } from './use-family-operations'
import { useFolderEntries } from './use-folder-entries'
import { useFolderFocus } from './use-folder-focus'
import { useFolderSharing } from './use-folder-sharing'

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
  const operations = useFamilyOperations(onPendingChange)
  const { contentChange, sharePending, shareError, reset, runContent } = operations
  const [overview, setOverview] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const folders = useQuery({
    queryKey: ['family', 'folders'],
    queryFn: ({ signal }) => familyApi.folders(signal),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  })
  // Query notifications may arrive after the next paint. Hide the old
  // report in the same event that requests a fresh owner list.
  const [refreshing, setRefreshing] = useState(false)
  const refreshReport = () => {
    if (refreshing) return
    setRefreshing(true)
    void folders.refetch().finally(() => setRefreshing(false))
  }
  const list = viewState(
    folders,
    (value) =>
      (section === 'mine' ? distinctLabels(value.myFolders) : value.sharedWithMe).flatMap(
        (folder) => folderSummary(folder) ?? [],
      ),
    unavailable,
  )
  const selected =
    list.status === 'ready' ? list.value.find((item) => item.id === folderId) : undefined
  const { entries, page, results, apply, filter, navigate } = useFolderEntries(
    selected?.id,
    path,
    !overview,
  )
  const focus = useFolderFocus(results.status === 'loading', page?.offset)
  const { sharing, sharingConfirmation, updateShare, retrySharing } = useFolderSharing(
    selected,
    operations,
  )
  const folderView: FamilyFolderView | undefined = selected
    ? {
        folder: selected,
        path,
        entries: results,
        page: page ? { total: page.total, offset: page.offset, limit: page.limit } : undefined,
        sharing,
      }
    : undefined
  const move = (id: string | undefined, nextPath = '') => {
    focus.cancel()
    navigate()
    setFolderId(id)
    setPath(nextPath)
    reset()
  }
  useEffect(() => {
    if (folderId && list.status === 'ready' && !selected) {
      navigate()
      setFolderId(undefined)
      setPath('')
      reset('The selected folder is no longer listed in the confirmed response.')
    }
  }, [folderId, list.status, selected, reset, navigate])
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
  const busy = contentChange.status === 'pending' || sharePending
  // A denial invalidates the folder details too. Return through a fresh
  // catalog read, never through the previously cached title or permissions.
  if (!overview && entries.error instanceof ApiError && [401, 403].includes(entries.error.status)) {
    return (
      <ErrorState
        title="Folder contents unavailable"
        message="Check which folders you can access now."
        action={
          <PillButton
            ref={focus.refresh}
            disabled={busy}
            onClick={() => {
              void folders.refetch()
              move(undefined)
            }}
          >
            Refresh folders
          </PillButton>
        }
      />
    )
  }
  if (overview && section === 'mine')
    return (
      <SharedByMe
        folders={folders}
        refreshing={refreshing}
        onRefresh={refreshReport}
        folderId={folderId}
        selected={selected}
        busy={busy}
        onReview={move}
        onBack={() => {
          if (busy) return
          if (folderId) {
            move(undefined)
            refreshReport()
          } else {
            setOverview(false)
            requestAnimationFrame(() => trigger.current?.focus())
          }
        }}
      >
        {selected?.canShare && sharing && (
          <FamilySharingPanel
            folderName={selected.name}
            state={sharing}
            busy={sharePending}
            error={shareError}
            success={sharingConfirmation}
            onRetry={retrySharing}
            onSave={updateShare}
            onRevoke={updateShare}
          />
        )}
      </SharedByMe>
    )
  return (
    <FamilySpace
      ownerOverview={
        <PillButton
          ref={trigger}
          disabled={busy}
          onClick={() => {
            setOverview(true)
            refreshReport()
          }}
        >
          Shared by me
        </PillButton>
      }
      section={section}
      hideSectionSelector
      folders={list}
      selected={folderView}
      contentsHeading={focus.heading}
      discovery={
        selected && (
          <FolderDiscovery
            key={JSON.stringify([selected.id, path])}
            filter={filter}
            disabled={busy}
            total={page?.total}
            onApply={(next) => {
              if (busy) return
              reset()
              focus.begin()
              apply(next)
            }}
          />
        )
      }
      filtered={!!filter.q}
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
        if (!busy && selected) {
          focus.begin(next)
          navigate(next)
          reset()
        }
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
      onRetryFolders={() => void folders.refetch()}
      onRetryEntries={() => void entries.refetch()}
      onRetrySharing={retrySharing}
      onSaveSharing={(member, access) => void updateShare(member, access)}
      onRemoveSharing={(member) => void updateShare(member)}
    />
  )
}

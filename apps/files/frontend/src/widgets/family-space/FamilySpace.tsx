import { EmptyState, ErrorState, Icon, LoadingState, PillButton, TonalSurface } from '@usecloud/ui'
import { SegmentedControl } from '@usecloud/ui/selection'
import { useEffect, useRef, useState } from 'react'

import { FileIcon } from '@/entities/file-entry'

import { FamilySharingPanel } from './FamilySharingPanel'
import type {
  FamilyFolderSummary,
  FamilyFolderView,
  FamilySection,
  SharedAccess,
  ViewState,
} from './types'

const sections = [
  { value: 'mine', label: 'My files' },
  { value: 'shared', label: 'Shared with me' },
] as const

const accessLabels = { owner: 'You own this folder', view: 'View only', edit: 'Can edit' }

export interface FamilySpaceProps {
  section: FamilySection
  folders: ViewState<readonly FamilyFolderSummary[]>
  selected?: FamilyFolderView
  changePending: boolean
  changeError?: string
  onSectionChange: (section: FamilySection) => void
  onOpen: (folderId: string) => void
  onBack: () => void
  onRetryFolders: () => void
  onRetryEntries: () => void
  onRetrySharing: () => void
  onSaveSharing: (memberId: string, access: SharedAccess) => void
  onRemoveSharing: (memberId: string) => void
}

/** Displays confirmed view data and emits UI intents. It does not implement
 * storage, identity, or authorization, nor invoke any application operations. */
export function FamilySpace(props: FamilySpaceProps) {
  const { section, folders, selected } = props
  const [sharingFolderId, setSharingFolderId] = useState<string>()
  const title = useRef<HTMLHeadingElement>(null)
  const returnId = useRef<string | null>(null)
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  const shareButton = useRef<HTMLButtonElement>(null)
  const sharingStart = useRef<HTMLHeadingElement>(null)
  const selectedId = selected?.folder.id
  const showSharing = !!selectedId && selectedId === sharingFolderId
  useEffect(() => {
    if (selectedId) title.current?.focus()
    else if (returnId.current) (buttons.current.get(returnId.current) ?? title.current)?.focus()
  }, [selectedId])
  useEffect(() => {
    if (showSharing) sharingStart.current?.focus()
  }, [showSharing])

  const open = (id: string) => {
    returnId.current = id
    setSharingFolderId(undefined)
    props.onOpen(id)
  }
  const back = () => {
    setSharingFolderId(undefined)
    props.onBack()
  }

  return (
    <section aria-label="Family files" className="mx-auto max-w-4xl min-w-0 space-y-4 p-4 sm:p-6">
      <header>
        <h2 className="text-title-large font-semibold">Family files</h2>
        <p className="mt-1 text-body-small text-on-surface-variant">
          My files are private unless you choose to share a folder. Shared with me shows folders
          explicitly shared with you. Existing Shared storage is separate and unchanged.
        </p>
      </header>
      {!selected ? (
        <>
          <SegmentedControl
            label="File section"
            options={sections}
            value={section}
            onChange={props.onSectionChange}
          />
          <h3 ref={title} tabIndex={-1} className="text-title-medium font-semibold">
            {section === 'mine' ? 'My files' : 'Shared with me'}
          </h3>
          {folders.status === 'loading' ? (
            <LoadingState message="Reading folders…" />
          ) : folders.status === 'error' ? (
            <ErrorState
              title="Could not read folders"
              message={folders.message}
              action={
                <PillButton
                  onClick={() => {
                    title.current?.focus()
                    props.onRetryFolders()
                  }}
                >
                  Retry
                </PillButton>
              }
            />
          ) : folders.value.length === 0 ? (
            <EmptyState
              title={section === 'mine' ? 'No personal folders yet' : 'No folders shared with you'}
              message={
                section === 'shared'
                  ? 'A folder appears here only when its owner shares it with you.'
                  : 'Personal folders will appear here when available.'
              }
            />
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2" aria-label="Folders">
              {folders.value.map((folder) => (
                <li key={folder.id}>
                  <TonalSurface className="space-y-2">
                    <PillButton
                      ref={(element) => {
                        if (element) buttons.current.set(folder.id, element)
                        else buttons.current.delete(folder.id)
                      }}
                      className="max-w-full justify-start text-start wrap-anywhere"
                      icon={<Icon name="folder" className="size-5 shrink-0" />}
                      onClick={() => open(folder.id)}
                    >
                      {folder.name}
                    </PillButton>
                    <p className="text-body-small wrap-anywhere text-on-surface-variant">
                      Owner: {folder.ownerName}
                    </p>
                    <p className="text-label-large">{accessLabels[folder.access]}</p>
                  </TonalSurface>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <>
          <PillButton
            tone="quiet"
            icon={<Icon name="arrowBack" className="size-5" />}
            onClick={back}
          >
            {section === 'mine' ? 'My files' : 'Shared with me'}
          </PillButton>
          <h3 ref={title} tabIndex={-1} className="text-title-medium font-semibold wrap-anywhere">
            {selected.folder.name}
          </h3>
          <TonalSurface className="space-y-2">
            <p className="text-label-large">{accessLabels[selected.folder.access]}</p>
            <p className="text-body-small wrap-anywhere">Owner: {selected.folder.ownerName}</p>
            <p className="text-body-small text-on-surface-variant">
              {selected.folder.access === 'owner'
                ? 'You choose who can view or edit this folder.'
                : selected.folder.access === 'view'
                  ? 'You can view files. You cannot change them or share this folder onward.'
                  : 'You can add files, create folders and make supported changes. You cannot share onward or permanently delete another person’s files.'}
            </p>
            {selected.folder.access === 'owner' && selected.sharing && !showSharing && (
              <PillButton ref={shareButton} onClick={() => setSharingFolderId(selected.folder.id)}>
                Manage sharing
              </PillButton>
            )}
          </TonalSurface>
          {showSharing && selected.folder.access === 'owner' && selected.sharing ? (
            <>
              <h3 ref={sharingStart} tabIndex={-1} className="text-title-medium">
                Sharing information
              </h3>
              <PillButton
                tone="quiet"
                onClick={() => {
                  setSharingFolderId(undefined)
                  requestAnimationFrame(() => shareButton.current?.focus())
                }}
              >
                Close sharing
              </PillButton>
              <FamilySharingPanel
                key={selected.folder.id}
                state={selected.sharing}
                busy={props.changePending}
                error={props.changeError}
                onRetry={() => {
                  sharingStart.current?.focus()
                  props.onRetrySharing()
                }}
                onSave={props.onSaveSharing}
                onRevoke={props.onRemoveSharing}
              />
            </>
          ) : (
            <>
              <h3 className="text-title-medium">Folder contents</h3>
              {selected.entries.status === 'loading' ? (
                <LoadingState message="Reading folder contents…" />
              ) : selected.entries.status === 'error' ? (
                <ErrorState
                  title="Folder contents unavailable"
                  message={selected.entries.message}
                  action={
                    <PillButton
                      onClick={() => {
                        title.current?.focus()
                        props.onRetryEntries()
                      }}
                    >
                      Retry
                    </PillButton>
                  }
                />
              ) : selected.entries.value.length === 0 ? (
                <EmptyState
                  title="This folder is empty"
                  message="No entries in the confirmed list."
                />
              ) : (
                <ul aria-label="Folder contents" className="space-y-2">
                  {selected.entries.value.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex min-w-0 items-center gap-3 rounded-shape-medium bg-surface-container p-3"
                    >
                      <FileIcon name={entry.name} directory={entry.kind === 'folder'} />
                      <span className="min-w-0 text-body-medium wrap-anywhere">{entry.name}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </>
      )}
      <p className="text-body-small text-on-surface-variant">
        Protection of personal folders by Backup is not confirmed here.
      </p>
    </section>
  )
}

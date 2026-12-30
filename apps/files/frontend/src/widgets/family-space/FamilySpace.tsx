import { EmptyState, ErrorState, Icon, LoadingState, PillButton, TonalSurface } from '@usecloud/ui'
import { SegmentedControl } from '@usecloud/ui/selection'
import { type ReactNode, type Ref, useEffect, useRef, useState } from 'react'

import { ContentOutcome, FamilyAddControls } from './FamilyAddControls'
import { FamilyContents } from './FamilyContents'
import { FamilySharingPanel } from './FamilySharingPanel'
import type {
  ContentChange,
  FamilyEntry,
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
  ownerOverview?: ReactNode
  hideSectionSelector?: boolean
  contentsHeading?: Ref<HTMLHeadingElement>
  discovery?: ReactNode
  filtered?: boolean
  onPageChange?: (offset: number) => void
  folders: ViewState<readonly FamilyFolderSummary[]>
  selected?: FamilyFolderView
  canCreatePersonal: boolean
  contentChange: ContentChange
  onCreatePersonal: (name: string) => void
  onCreateDirectory: (name: string) => void
  onUpload: (file: File) => void
  onOpenDirectory: (entry: FamilyEntry) => void
  onUp: () => void
  onDownload: (entry: FamilyEntry) => void
  changePending: boolean
  changeError?: string
  changeSuccess?: string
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
  }, [selectedId, selected?.path])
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
    <section aria-label="Family files" className="mx-auto max-w-4xl min-w-0 space-y-4">
      <header>
        <h2 className="text-title-large font-semibold">Family files</h2>
        {!selected && (
          <p className="mt-1 text-body-small text-on-surface-variant">
            My files are private unless you choose to share a folder. Shared with me shows folders
            explicitly shared with you. Existing Shared storage is separate and unchanged.
          </p>
        )}
      </header>
      {!selected ? (
        <>
          {!props.hideSectionSelector && (
            <SegmentedControl
              label="File section"
              options={sections}
              value={section}
              onChange={props.onSectionChange}
            />
          )}
          <h3 ref={title} tabIndex={-1} className="text-title-medium font-semibold">
            {section === 'mine' ? 'My files' : 'Shared with me'}
          </h3>
          <ContentOutcome change={props.contentChange} />
          {section === 'mine' && folders.status === 'ready' && props.canCreatePersonal && (
            <>
              <FamilyAddControls
                personal
                change={props.contentChange}
                create={props.onCreatePersonal}
              />
            </>
          )}
          {section === 'mine' && props.ownerOverview}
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
            disabled={props.contentChange.status === 'pending' || props.changePending}
            onClick={back}
          >
            {section === 'mine' ? 'My files' : 'Shared with me'}
          </PillButton>
          <h3 ref={title} tabIndex={-1} className="text-title-medium font-semibold wrap-anywhere">
            {selected.folder.name}
          </h3>
          <TonalSurface className="space-y-2">
            <p className="text-label-large">{accessLabels[selected.folder.access]}</p>
            <p className="text-body-small text-on-surface-variant">
              {selected.folder.access === 'owner'
                ? 'Folder ownership is separate from server ownership. Sharing controls are available only when confirmed.'
                : selected.folder.access === 'view'
                  ? 'You can download files. You cannot add files or share this folder onward.'
                  : 'You can download files, add new files and create folders. Overwriting, deletion and onward sharing are not available.'}
            </p>
            {selected.folder.canShare && selected.sharing && !showSharing && (
              <PillButton
                ref={shareButton}
                disabled={props.contentChange.status === 'pending'}
                onClick={() => setSharingFolderId(selected.folder.id)}
              >
                Manage sharing
              </PillButton>
            )}
          </TonalSurface>
          {showSharing && selected.folder.canShare && selected.sharing ? (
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
                key={JSON.stringify([selected.folder.id, selected.folder.name])}
                folderName={selected.folder.name}
                state={selected.sharing}
                busy={props.changePending}
                error={props.changeError}
                success={props.changeSuccess}
                onRetry={() => {
                  sharingStart.current?.focus()
                  props.onRetrySharing()
                }}
                onSave={props.onSaveSharing}
                onRevoke={props.onRemoveSharing}
              />
            </>
          ) : (
            <FamilyContents
              key={selected.folder.id + '|' + selected.path}
              selected={selected}
              contentsHeading={props.contentsHeading}
              discovery={props.discovery}
              filtered={props.filtered}
              change={props.contentChange}
              onRetry={() => {
                title.current?.focus()
                props.onRetryEntries()
              }}
              onUp={props.onUp}
              onOpenDirectory={props.onOpenDirectory}
              onDownload={props.onDownload}
              onCreate={props.onCreateDirectory}
              onUpload={props.onUpload}
              onPageChange={props.onPageChange}
            />
          )}
        </>
      )}
      <p className="text-body-small text-on-surface-variant">
        Protection of personal folders by Backup is not confirmed here.
      </p>
    </section>
  )
}

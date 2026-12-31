import { Icon, PillButton, TonalSurface } from '@usecloud/ui'
import { SegmentedControl } from '@usecloud/ui/selection'
import { type ReactNode, type Ref, useEffect, useRef, useState } from 'react'

import { ContentOutcome, FamilyAddControls } from './FamilyAddControls'
import { FamilyContents } from './FamilyContents'
import { FamilySharingPanel } from './FamilySharingPanel'
import { FolderRoster } from './FolderRoster'
import { allReceived } from './ReceivedFolders'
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
  focusListOnMount?: boolean
  onFolderFocus?: (heading: HTMLHeadingElement) => void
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
  const [filter, changeFilter] = useState(allReceived)
  const [sharingFolderId, setSharingFolderId] = useState<string>()
  const title = useRef<HTMLHeadingElement>(null)
  const returnId = useRef<string | null>(null)
  const buttons = useRef(new Map<string, HTMLButtonElement>())
  const shareButton = useRef<HTMLButtonElement>(null)
  const sharingStart = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (section !== 'shared' || folders.status !== 'ready') changeFilter(allReceived)
  }, [section, folders.status])
  const restoreList = useRef(props.focusListOnMount)
  useEffect(() => {
    if (restoreList.current && document.activeElement === document.body) title.current?.focus()
    restoreList.current = false
  }, [])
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
  const refresh = () => {
    title.current?.focus()
    props.onRetryFolders()
  }
  const back = () => {
    setSharingFolderId(undefined)
    props.onBack()
  }

  return (
    <section aria-label="Family files" className="mx-auto max-w-4xl min-w-0 space-y-4">
      <header>
        <h2 className="text-title-large font-semibold">Family files</h2>
        {!selected && section === 'mine' && (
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
          <div className="flex flex-wrap items-center justify-between gap-1">
            <h3 ref={title} tabIndex={-1} className="text-title-medium font-semibold wrap-anywhere">
              {section === 'mine' ? 'My files' : 'Shared with me'}
            </h3>
            {section === 'shared' && folders.status === 'ready' && (
              <PillButton tone="quiet" onClick={refresh}>
                Refresh folders
              </PillButton>
            )}
          </div>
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
          <FolderRoster
            folders={folders}
            section={section}
            filter={filter}
            change={changeFilter}
            open={open}
            register={(id, element) => {
              if (element) buttons.current.set(id, element)
              else buttons.current.delete(id)
            }}
            retry={refresh}
          />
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
          <h3
            ref={title}
            onFocus={(e) => props.onFolderFocus?.(e.currentTarget)}
            tabIndex={-1}
            className="text-title-medium font-semibold wrap-anywhere"
          >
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

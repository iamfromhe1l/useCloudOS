import { EmptyState, ErrorState, Icon, LoadingState, PillButton, TonalSurface } from '@usecloud/ui'

import { type allReceived, ReceivedFolders } from './ReceivedFolders'
import type { FamilyFolderSummary, FamilySection, ViewState } from './types'

export function FolderRoster({
  folders,
  section,
  filter,
  change,
  open,
  register,
  retry,
}: {
  folders: ViewState<readonly FamilyFolderSummary[]>
  section: FamilySection
  filter: typeof allReceived
  change: (next: typeof allReceived) => void
  open: (id: string) => void
  register: (id: string, element: HTMLButtonElement | null) => void
  retry: () => void
}) {
  return (
    <>
      {folders.status === 'loading' ? (
        <LoadingState message="Reading folders…" />
      ) : folders.status === 'error' ? (
        <ErrorState
          title="Could not read folders"
          message={folders.message}
          action={<PillButton onClick={retry}>Retry</PillButton>}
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
      ) : section === 'shared' ? (
        <ReceivedFolders
          folders={folders.value}
          filter={filter}
          change={change}
          open={open}
          register={register}
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2" aria-label="Folders">
          {folders.value.map((folder) => (
            <li key={folder.id}>
              <TonalSurface className="space-y-2">
                <PillButton
                  ref={(element) => register(folder.id, element)}
                  className="max-w-full justify-start text-start wrap-anywhere"
                  icon={<Icon name="folder" className="size-5 shrink-0" />}
                  onClick={() => open(folder.id)}
                >
                  {folder.name}
                </PillButton>
                <p className="text-label-large">You own this folder</p>
              </TonalSurface>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

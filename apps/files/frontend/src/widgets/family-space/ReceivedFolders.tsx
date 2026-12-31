import { Icon, PillButton, SelectField, TextField, TonalSurface } from '@usecloud/ui'
import { useId, useRef } from 'react'

import { folderLabelKey } from './family-view-adapter'
import type { FamilyFolderSummary } from './types'

export const allReceived = { query: '', access: 'all' }

export function ReceivedFolders({
  folders,
  filter,
  change,
  open,
  register,
}: {
  folders: readonly FamilyFolderSummary[]
  filter: typeof allReceived
  change: (filter: typeof allReceived) => void
  open: (id: string) => void
  register: (id: string, element: HTMLButtonElement | null) => void
}) {
  const prefix = useId()
  const search = useRef<HTMLInputElement>(null)
  const term = folderLabelKey(filter.query).toUpperCase()
  const named = folders.filter((folder) => folderLabelKey(folder.name).toUpperCase().includes(term))
  const editable = named.filter((folder) => folder.access === 'edit').length
  const visible = named.filter(
    (folder) => filter.access === 'all' || folder.access === filter.access,
  )
  function reset() {
    change(allReceived)
    search.current?.focus()
  }
  return (
    <>
      <TonalSurface className="space-y-2 max-[320px]:px-1!">
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-[2_1_14rem]">
            <TextField
              ref={search}
              type="search"
              label="Find a folder"
              value={filter.query}
              autoComplete="off"
              spellCheck={false}
              maxLength={256}
              onChange={(event) => change({ ...filter, query: event.target.value })}
              onKeyDown={(event) => {
                if (
                  event.key === 'Escape' &&
                  !event.nativeEvent.isComposing &&
                  (filter.query || filter.access !== 'all')
                ) {
                  event.preventDefault()
                  event.stopPropagation()
                  reset()
                }
              }}
            />
          </div>
          <div className="min-w-0 flex-[1_1_12rem]">
            <SelectField
              label="My access"
              value={filter.access}
              onChange={(event) => change({ ...filter, access: event.target.value })}
            >
              <option value="all">All ({named.length})</option>
              <option value="edit">Can edit ({editable})</option>
              <option value="view">View only ({named.length - editable})</option>
            </SelectField>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-1">
          <p role="status" className="text-body-small wrap-anywhere">
            {filter.access === 'edit'
              ? 'Can edit · '
              : filter.access === 'view'
                ? 'View only · '
                : ''}
            {visible.length
              ? visible.length + ' of ' + folders.length + ' folders'
              : 'No matching folders'}
          </p>
          {(filter.query || filter.access !== 'all') && (
            <PillButton tone="quiet" onClick={reset}>
              Clear filters
            </PillButton>
          )}
        </div>
      </TonalSurface>
      {visible.length > 0 && (
        <ul aria-label="Folders" className="grid gap-2 sm:grid-cols-2">
          {visible.map((folder, index) => (
            <li key={folder.id} className="min-w-0">
              <button
                type="button"
                aria-labelledby={prefix + 'name' + index}
                aria-describedby={prefix + 'access' + index}
                ref={(element) => register(folder.id, element)}
                onClick={() => open(folder.id)}
                className="flex h-full w-full items-center gap-3 rounded-shape-panel-inner bg-surface-container-high p-3 text-start hover:bg-secondary-container focus-visible:outline-offset-[-3px] max-[360px]:gap-1 max-[360px]:p-2"
              >
                <Icon name="folder" className="size-6 shrink-0 text-primary max-[360px]:hidden!" />
                <span className="min-w-0 flex-1 wrap-anywhere">
                  <bdi
                    id={prefix + 'name' + index}
                    className="block text-title-medium font-semibold whitespace-pre-wrap"
                  >
                    {folder.name}
                  </bdi>
                  <span
                    id={prefix + 'access' + index}
                    className="block text-body-small text-on-surface-variant"
                  >
                    {folder.access === 'edit' ? 'Can edit' : 'View only'}
                  </span>
                </span>
                <Icon name="chevronRight" className="size-5 shrink-0 max-[360px]:hidden!" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

import { Icon, PillButton, TonalSurface } from '@usecloud/ui'
import type { Ref } from 'react'

import type { readOutgoing } from './read-outgoing'
import type { FamilyMember, SharedAccess } from './types'

type Report = Awaited<ReturnType<typeof readOutgoing>>
type Group = FamilyMember & { folders: { id: string; name: string; access: SharedAccess }[] }
export type ReviewTarget = { folder: string; member?: string }

export function byMember(rows: Report, editOnly: boolean) {
  const groups = new Map<string, Group>()
  let edits = 0
  for (const row of rows) {
    for (const { id, name, access } of row.shares) {
      if (access === 'edit') edits++
      else if (editOnly) continue
      const group: Group = groups.get(id) ?? { id, name, folders: [] }
      group.folders.push({ id: row.id, name: row.name, access })
      groups.set(id, group)
    }
  }
  return { groups: [...groups.values()], edits }
}

export function MemberAccess({
  rows,
  editOnly,
  onFilter,
  onReview,
  returnTo,
  actionRef,
}: {
  rows: Report
  editOnly: boolean
  onFilter: () => void
  onReview: (target: ReviewTarget) => void
  returnTo?: ReviewTarget
  actionRef: Ref<HTMLButtonElement>
}) {
  const { groups, edits } = byMember(rows, editOnly)
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <PillButton
          aria-pressed={editOnly}
          icon={editOnly ? <Icon name="checkCircle" className="size-5 shrink-0" /> : undefined}
          className="flex-wrap @max-[14rem]:px-1"
          tone={editOnly ? 'tonal' : 'outlined'}
          onClick={onFilter}
        >
          Edit only ({edits})
        </PillButton>
        <p role="status" className="text-body-small text-on-surface-variant">
          {groups.length
            ? groups.length + (groups.length === 1 ? ' member' : ' members')
            : 'No members have Edit access.'}
        </p>
      </div>
      {groups.map((group) => (
        <TonalSurface
          key={group.id}
          className="min-w-0 space-y-2 p-2 @max-[14rem]:p-1 @min-[22rem]:p-3"
        >
          <h3 className="text-title-medium font-semibold wrap-anywhere">
            <bdi>{group.name}</bdi>
          </h3>
          <ul className="space-y-1">
            {group.folders.map((folder) => (
              <li
                key={folder.id}
                className="flex flex-wrap items-center gap-2 rounded-shape-control bg-surface p-2 @max-[14rem]:p-1"
              >
                <div className="min-w-0 flex-1 basis-32 wrap-anywhere">
                  <bdi>{folder.name}</bdi>
                  <strong className="block text-label-large text-on-surface-variant">
                    {folder.access === 'edit' ? 'Edit' : 'View'}
                  </strong>
                </div>
                <PillButton
                  ref={
                    returnTo?.member === group.id && returnTo.folder === folder.id
                      ? actionRef
                      : undefined
                  }
                  tone="tonal"
                  className="@max-[14rem]:px-1"
                  aria-label={'Review access for ' + folder.name + ' · ' + group.name}
                  onClick={() => onReview({ folder: folder.id, member: group.id })}
                >
                  Review access
                </PillButton>
              </li>
            ))}
          </ul>
        </TonalSurface>
      ))}
    </>
  )
}

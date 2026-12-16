import { expect, it } from 'vitest'

import {
  confirmSharingChange,
  entrySummary,
  folderSummary,
  sharingSummary,
} from './family-view-adapter'

it('maps only confirmed display flags; folder ownership does not imply edit or sharing', () => {
  const folder = {
    id: 'example',
    name: 'Example',
    owned: true,
    capabilities: { view: true, edit: false, share: false, delete: false },
  }
  expect(folderSummary(folder)).toEqual({
    id: 'example',
    name: 'Example',
    access: 'owner',
    canAdd: false,
    canShare: false,
  })
  expect(
    folderSummary({ ...folder, capabilities: { ...folder.capabilities, view: false } }),
  ).toBeUndefined()
  expect(
    folderSummary({
      ...folder,
      owned: false,
      capabilities: { ...folder.capabilities, edit: true },
    }),
  ).toMatchObject({ access: 'edit', canAdd: true, canShare: false })
})
it('projects ordinary entries and distinguishes inactive grants without inventing names', () => {
  expect(entrySummary({ name: 'Notes', path: 'Notes', kind: 'directory' })).toEqual({
    name: 'Notes',
    path: 'Notes',
    kind: 'folder',
  })
  const result = sharingSummary(
    [{ id: 'a', name: 'Example member' }],
    [
      { member: 'a', access: 'view', active: true },
      { member: 'b', access: 'edit', active: false },
    ],
  )
  expect(result.shares).toEqual([{ id: 'a', name: 'Example member', access: 'view' }])
  expect(result.inactiveCount).toBe(1)
})

it('confirms only the intended member and active grant', () => {
  const members = [{ id: 'member', name: 'Example' }]
  const view = { member: 'member', access: 'view', active: true } as const
  expect(confirmSharingChange(members, [view], 'member', 'view')).toBe(
    'View access confirmed for Example.',
  )
  expect(confirmSharingChange(members, [view], 'member', 'edit')).toBeUndefined()
  expect(confirmSharingChange(members, [view], 'member')).toBeUndefined()
  expect(confirmSharingChange([], [], 'member')).toBeUndefined()
  expect(confirmSharingChange(members, [{ ...view, active: false }], 'member')).toBe(
    'Access removed for Example.',
  )
})

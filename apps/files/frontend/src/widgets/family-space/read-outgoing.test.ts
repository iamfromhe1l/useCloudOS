import { afterEach, expect, it, vi } from 'vitest'

import { familyApi } from '@/shared/api/family'

import { confirmSharingChange, sharingSummary } from './family-view-adapter'
import { byMember } from './MemberAccess'
import { readOutgoing } from './read-outgoing'

const folder = {
  id: 'one',
  name: 'Notes',
  owned: true,
  capabilities: { view: true, edit: true, share: true, delete: false },
}
const signal = new AbortController().signal
afterEach(() => {
  vi.restoreAllMocks()
})

it('never reads grants without confirmed ownership, view and sharing', async () => {
  const grants = vi.spyOn(familyApi, 'grants')
  for (const invalid of [
    { ...folder, owned: false },
    { ...folder, capabilities: { ...folder.capabilities, share: false } },
    { ...folder, capabilities: { ...folder.capabilities, view: false } },
  ]) {
    await expect(readOutgoing([invalid], signal)).rejects.toThrow()
  }
  expect(grants).not.toHaveBeenCalled()
})
it('hides inactive grants without resolving past members', async () => {
  vi.spyOn(familyApi, 'grants').mockResolvedValue({
    grants: [{ member: 'past', active: false, access: 'edit' }],
  })
  const members = vi.spyOn(familyApi, 'members')
  await expect(readOutgoing([folder], signal)).resolves.toEqual([])
  expect(members).not.toHaveBeenCalled()
})
it('does not report empty when an active recipient cannot be confirmed', async () => {
  vi.spyOn(familyApi, 'grants').mockResolvedValue({
    grants: [{ member: 'missing', active: true, access: 'view' }],
  })
  vi.spyOn(familyApi, 'members').mockResolvedValue({ members: [] })
  await expect(readOutgoing([folder], signal)).rejects.toThrow()
})
it('stops before another folder when leaving the report', async () => {
  const abort = new AbortController()
  const grants = vi.spyOn(familyApi, 'grants').mockImplementation(async () => {
    abort.abort()
    return { grants: [] }
  })
  await expect(readOutgoing([folder, { ...folder, id: 'two' }], abort.signal)).rejects.toThrow()
  expect(grants).toHaveBeenCalledTimes(1)
})

it('keeps two people with the same name distinct across active folder grants and the picker', async () => {
  const roster = [
    { id: 'two', name: 'Alex' },
    { id: 'one', name: 'Alex' },
  ]
  const edit = { member: 'two', access: 'edit', active: true } as const
  const view = { member: 'one', access: 'view', active: true } as const
  vi.spyOn(familyApi, 'members').mockResolvedValue({ members: roster })
  vi.spyOn(familyApi, 'grants')
    .mockResolvedValueOnce({ grants: [edit, view, { ...edit, member: 'old', active: false }] })
    .mockResolvedValueOnce({ grants: [view] })
  const rows = await readOutgoing([folder, { ...folder, id: 'other', name: 'Photos' }], signal)
  expect(byMember(rows, false)).toEqual({
    edits: 1,
    groups: [
      { id: 'two', name: 'Alex · 2', folders: [{ id: 'one', name: 'Notes', access: 'edit' }] },
      {
        id: 'one',
        name: 'Alex · 1',
        folders: [
          { id: 'one', name: 'Notes', access: 'view' },
          { id: 'other', name: 'Photos', access: 'view' },
        ],
      },
    ],
  })
  expect(byMember(rows, true).groups.map((person) => person.id)).toEqual(['two'])
  expect(byMember(rows.slice(1), true)).toEqual({ groups: [], edits: 0 })
  expect(sharingSummary([...roster].reverse(), [edit, view]).shares).toEqual(rows[0]!.shares)
  expect(confirmSharingChange(roster, [view], 'two')).toBe('Access removed for Alex · 2.')
})

it('rejects malformed identities, duplicate grants and incomplete membership as a single report', async () => {
  const user = { id: 'one', name: 'Alex' }
  const active = { member: user.id, access: 'view', active: true } as const
  const grants = vi.spyOn(familyApi, 'grants').mockResolvedValue({ grants: [active] })
  const members = vi.spyOn(familyApi, 'members')
  for (const roster of [[user, user], [{ ...user, name: ' ' }], [{ ...user, id: '' }], []]) {
    members.mockResolvedValue({ members: roster })
    await expect(readOutgoing([folder], signal)).rejects.toThrow()
  }
  members.mockResolvedValue({ members: [user] })
  grants.mockResolvedValueOnce({ grants: [active, active] })
  await expect(readOutgoing([folder], signal)).rejects.toThrow()
  await expect(readOutgoing([folder, folder], signal)).rejects.toThrow()
})

it('numbers by stable folder ID before filtering, reserving even unshared names', async () => {
  const roster = [{ ...folder, id: 'two' }, folder, { ...folder, id: 'private', name: 'Notes · 1' }]
  vi.spyOn(familyApi, 'grants').mockImplementation(async (id) => ({
    grants: id === 'private' ? [] : [{ member: 'a', active: true, access: 'view' }],
  }))
  vi.spyOn(familyApi, 'members').mockResolvedValue({ members: [{ id: 'a', name: 'Alex' }] })
  for (const list of [roster, [...roster].reverse()]) {
    const rows = await readOutgoing(list, signal)
    expect(Object.fromEntries(rows.map((row) => [row.id, row.name]))).toEqual({
      one: 'Notes · 2',
      two: 'Notes · 3',
    })
  }
})

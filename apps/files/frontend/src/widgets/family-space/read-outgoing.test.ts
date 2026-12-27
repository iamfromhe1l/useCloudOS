import { afterEach, expect, it, vi } from 'vitest'

import { familyApi } from '@/shared/api/family'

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

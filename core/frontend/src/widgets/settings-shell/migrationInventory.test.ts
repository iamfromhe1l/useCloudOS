import { expect, it } from 'vitest'

import { inventoryText, migrationInventory } from './migrationInventory'

it('projects only known portable identity fields, never entire registry records', () => {
  const result = migrationInventory([
    {
      manifest: {
        metadata: {
          id: 'files',
          name: 'Files',
          version: '0.4.0',
          author: 'private-author',
          description: 'private-description',
        },
        runtime: { image: 'private-host.invalid/app', environment: { SECRET: 'private-secret' } },
        frontend: { url: 'https://private-host.invalid/?token=private-token' },
        settings: { password: 'private-password' },
      },
      status: 'running',
      grants: ['private-grant'],
      publisherKey: 'private-key',
      lastError: 'private-path',
    },
    { manifest: { metadata: { id: 'backup', name: 'Backup', version: '1.0.0-rc.1' } } },
  ])
  const expected = [
    { id: 'files', name: 'Files', version: '0.4.0' },
    { id: 'backup', name: 'Backup', version: '1.0.0-rc.1' },
  ]
  expect(result).toEqual({ apps: expected, omitted: 0, incomplete: 0 })
  expect(JSON.parse(inventoryText(result.apps))).toEqual({ applications: expected })
  expect(inventoryText(result.apps)).not.toContain('private')
})

it('omits invalid or duplicate IDs and drops ambiguous names and version strings rather than guessing', () => {
  const result = migrationInventory([
    null,
    {
      manifest: {
        metadata: {
          id: 'files',
          name: 'Files https://fixture.invalid/?token=secret',
          version: '1.0.0+private-host',
        },
      },
    },
    { manifest: { metadata: { id: 'files', name: 'Duplicate' } } },
    { manifest: { metadata: { id: '/private/path', name: 'Path', version: '1.0.0' } } },
    { manifest: { metadata: { id: 'notes', name: 'Home Notes (家庭)', version: null } } },
    { manifest: { metadata: { id: 'images', name: 'private-host.invalid', version: '1.0.0' } } },
  ])
  expect(result).toEqual({
    apps: [
      { id: 'files' },
      { id: 'notes', name: 'Home Notes (家庭)' },
      { id: 'images', version: '1.0.0' },
    ],
    omitted: 3,
    incomplete: 3,
  })
  const exported = inventoryText(result.apps)
  expect(exported).not.toMatch(/secret|private|Duplicate/)
})

it('rejects trailing newline identities and metadata', () => {
  const result = migrationInventory([
    { manifest: { metadata: { id: 'files\n', name: 'Files', version: '1.0.0' } } },
    { manifest: { metadata: { id: 'backup', name: 'Backup\n', version: '1.0.0\n' } } },
  ])
  expect(result).toEqual({ apps: [{ id: 'backup' }], omitted: 1, incomplete: 1 })
})

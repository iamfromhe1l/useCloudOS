import { describe, expect, it } from 'vitest'

import type { InstalledApplication } from '@/entities/application'
import type { Filesystem } from '@/entities/storage'

import { appState, dataMountWarning, setupNeeded, storageHint } from './model'

const installed = (id: string, status = 'running') =>
  ({
    manifest: { metadata: { id }, frontend: { type: 'web-component' } },
    status,
    grants: ['storage.shared.read', 'background.run'],
  }) as InstalledApplication

describe('setup guidance', () => {
  const files = installed('files'),
    backup = installed('backup')
  it('does not infer setup completion or an installation from an unknown registry', () => {
    expect(setupNeeded(undefined)).toBe(false)
    expect(setupNeeded([])).toBe(true)
    expect(setupNeeded([files])).toBe(true)
    expect(setupNeeded([backup])).toBe(true)
    expect(setupNeeded([files, backup])).toBe(false)
    expect(setupNeeded([installed('other')])).toBe(false)
    expect(appState([files, files], 'files')).toBe('unknown')
  })
  it('distinguishes lifecycle from effective grants', () => {
    for (const status of ['failed', 'stopped'])
      expect(appState([installed('backup', status)], 'backup')).toBe(status)
    expect(appState([installed('files', 'starting')], 'files')).toBe('installed')
    expect(appState([{ ...backup, effectivePermissions: ['storage.shared.read'] }], 'backup')).toBe(
      'restricted',
    )
    expect(appState([{ ...files, publisherRevoked: true }], 'files')).toBe('restricted')
  })
  it('never upgrades a cached mount or claims write access', () => {
    const disk = { mount_point: '/data', available_bytes: 7, mount_mode: 'read-only' } as Filesystem
    expect(dataMountWarning(disk, true)).toBe('read-only')
    expect(dataMountWarning(disk, false)).toBe('unconfirmed')
    expect(dataMountWarning({ ...disk, mount_point: '/data/shared' }, true)).toBeUndefined()
    expect(dataMountWarning({ ...disk, mount_mode: 'unknown' }, true)).toBeUndefined()
    expect(dataMountWarning(undefined, true)).toBeUndefined()
    expect(storageHint(disk, false, true).hint).toBe('Capacity unconfirmed')
    expect(storageHint(disk, true, true).hint).toMatch(/Read-only/)
    expect(storageHint(undefined, true, false).priority).toBe(true)
    expect(storageHint({ ...disk, mount_mode: undefined }, true, true).hint).toMatch(
      /Capacity reported/,
    )
    expect(
      storageHint({ ...disk, mount_mode: 'read-write', available_bytes: 0 }, true, true).priority,
    ).toBe(true)
  })
})

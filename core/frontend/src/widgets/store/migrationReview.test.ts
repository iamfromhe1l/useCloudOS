import { expect, it, vi } from 'vitest'

import { inventoryText, migrationInventory } from '@/shared/lib'

import {
  localStatus,
  MAX_INVENTORY_APPS,
  MAX_INVENTORY_BYTES,
  parseInventory,
  readInventory,
} from './migrationReview'

it('accepts the current export including optional fields and empty inventory', () => {
  const projected = migrationInventory([
    { manifest: { metadata: { id: 'files', name: 'Files', version: '1.0.0' } } },
    { manifest: { metadata: { id: 'backup' } } },
  ])
  expect(parseInventory(inventoryText(projected.apps))).toEqual({
    status: 'ready',
    apps: [{ id: 'files', name: 'Files', version: '1.0.0' }, { id: 'backup' }],
  })
  expect(parseInventory(inventoryText([]))).toEqual({ status: 'ready', apps: [] })
})

it('rejects unsupported format, ordinary extra fields, invalid values and duplicates without echoing input', () => {
  for (const value of [
    {},
    { applications: null },
    { applications: [], format: 'other' },
    { applications: [{ id: 'files', label: 'Example label' }] },
    { applications: [{ id: 'Files' }] },
    { applications: [{ id: 'files', name: ' Example' }] },
    { applications: [{ id: 'files', version: 'draft' }] },
    { applications: [{ id: 'files' }, { id: 'files' }] },
  ])
    expect(parseInventory(JSON.stringify(value)).status).toBe('error')
  expect(parseInventory('{')).toEqual({
    status: 'error',
    message: 'Could not read JSON. Choose an application inventory exported by useCloudOS.',
  })
})

it('limits entry count and checks file size before reading', async () => {
  const apps = Array.from({ length: MAX_INVENTORY_APPS }, (_, i) => ({ id: 'example-' + i }))
  expect(parseInventory(inventoryText(apps)).status).toBe('ready')
  expect(parseInventory(inventoryText([...apps, { id: 'extra' }])).status).toBe('error')
  const text = vi.fn(async () => inventoryText([]))
  expect((await readInventory({ size: MAX_INVENTORY_BYTES + 1, text })).status).toBe('error')
  expect(text).not.toHaveBeenCalled()
  expect(await readInventory({ size: MAX_INVENTORY_BYTES, text })).toEqual({
    status: 'ready',
    apps: [],
  })
  expect(text).toHaveBeenCalledOnce()
  expect(
    (
      await readInventory({
        size: 10,
        text: async () => {
          throw new Error('read failure')
        },
      })
    ).status,
  ).toBe('error')
})

it('distinguishes presence, version comparison and unknown independently of catalog', () => {
  const app = { id: 'files', version: '1.0.0' }
  expect(localStatus(app, undefined)).toBe('unknown')
  expect(localStatus(app, new Map())).toBe('missing')
  expect(localStatus(app, new Map([['files', '1.0.0']]))).toBe('same')
  expect(localStatus(app, new Map([['files', '2.0.0']]))).toBe('different')
  expect(localStatus(app, new Map([['files', undefined]]))).toBe('unspecified')
  expect(localStatus({ id: 'files' }, new Map([['files', '1.0.0']]))).toBe('unspecified')
})

it('exports a bounded partial inventory that Store can read when more than 256 apps are installed', () => {
  const fixtures = Array.from({ length: MAX_INVENTORY_APPS + 1 }, (_, index) => ({
    manifest: { metadata: { id: 'example-' + index, name: 'Example', version: '1.0.0' } },
  }))
  const projected = migrationInventory(fixtures)
  expect(projected.apps).toHaveLength(MAX_INVENTORY_APPS)
  expect(projected.omitted).toBe(1)
  expect(projected.limitOmitted).toBe(1)
  expect(parseInventory(inventoryText(projected.apps))).toEqual({
    status: 'ready',
    apps: projected.apps,
  })
  expect(projected.apps.at(-1)?.id).toBe('example-255')
})

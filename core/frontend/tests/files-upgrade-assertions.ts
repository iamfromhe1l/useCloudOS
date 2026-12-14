import { type APIRequestContext, expect } from '@playwright/test'

export interface FilesApp {
  manifest: { metadata: { id: string; version: string }; permissions: string[] }
  status: string
  trust?: string
  digest?: string
  publisherKey?: string
  grants?: string[]
  effectivePermissions?: string[]
  updateSnapshot?: string
}

export async function readFilesRegistry(request: APIRequestContext): Promise<FilesApp[]> {
  const response = await request.get('/api/v1/apps', { maxRedirects: 0 })
  expect(response.ok()).toBe(true)
  const { applications } = await response.json()
  return applications
}

export function assertSharedPermissions(app: ReturnType<typeof pairedRegistryEntry>) {
  const shared = ['storage.shared.read', 'storage.shared.write']
  expect(app.grants).toEqual(expect.arrayContaining(shared))
  expect(app.effectivePermissions).toEqual(expect.arrayContaining(shared))
}

export function pairedRegistryEntry(
  app: FilesApp | undefined,
  version: string,
  digest: string,
  publisherKey: string,
) {
  expect(app?.manifest.metadata.version).toBe(version)
  expect(app?.status).toBe('running')
  expect(app?.digest).toBe(digest)
  expect(app?.publisherKey).toBe(publisherKey)
  expect(app?.trust).toBe('verified')
  expect(app?.updateSnapshot).toMatch(/^[0-9a-f]{64}$/)
  if (!app || !Array.isArray(app.grants) || !Array.isArray(app.effectivePermissions)) {
    throw new Error('Expected confirmed Files registry permission state')
  }
  return { ...app, grants: app.grants, effectivePermissions: app.effectivePermissions }
}

export function assertRetainedPermissions(
  before: ReturnType<typeof pairedRegistryEntry>,
  after: ReturnType<typeof pairedRegistryEntry>,
) {
  const oldPermissions = before.manifest.permissions
  expect(after.manifest.permissions).toEqual(expect.arrayContaining(oldPermissions))
  expect(after.grants.filter((p) => oldPermissions.includes(p)).sort()).toEqual(
    [...before.grants].sort(),
  )
  expect(after.effectivePermissions.filter((p) => oldPermissions.includes(p)).sort()).toEqual(
    [...before.effectivePermissions].sort(),
  )
}

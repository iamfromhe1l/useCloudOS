import { type APIRequestContext, expect, type Locator } from '@playwright/test'

const familyPermission = 'files.family'

export async function assertFamilyConsent(dialog: Locator, updating: boolean) {
  const row = dialog.getByRole('listitem').filter({
    hasText: 'Read, edit and share family folders within assigned access',
  })
  if (!updating) {
    await expect(row).toHaveCount(0)
    return
  }
  await expect(dialog.getByText(/— NEW access/)).toHaveCount(1)
  await expect(row).toHaveCount(1)
  await expect(row.getByText(/— NEW access/)).toBeVisible()
  const details = row.locator('details')
  await details.getByText('Technical identifier', { exact: true }).click()
  await expect(details).toHaveAttribute('open', '')
  await expect(details).toHaveText(/^Technical identifier\s*files\.family$/)
}

export async function assertCoreBuild(
  request: APIRequestContext,
  expected: { version: string; commit: string; build_time: string },
) {
  const response = await request.get('/api/v1/version', { maxRedirects: 0 })
  expect(response.ok()).toBe(true)
  expect(await response.json()).toEqual(expect.objectContaining(expected))
}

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
  if (version === '0.6.0') {
    // Base and cancelled target must not have the Family capability.
    expect(app.manifest.permissions).not.toContain(familyPermission)
    expect(app.grants).not.toContain(familyPermission)
    expect(app.effectivePermissions).not.toContain(familyPermission)
  }
  return { ...app, grants: app.grants, effectivePermissions: app.effectivePermissions }
}

export function assertRetainedPermissions(
  before: ReturnType<typeof pairedRegistryEntry>,
  after: ReturnType<typeof pairedRegistryEntry>,
) {
  const oldPermissions = before.manifest.permissions
  expect([...after.manifest.permissions].sort()).toEqual(
    [...oldPermissions, familyPermission].sort(),
  )
  expect([...after.grants].sort()).toEqual([...before.grants, familyPermission].sort())
  // EffectivePermissions is a platform capability projection, not evidence
  // of family membership or access to a private/shared folder.
  expect(
    after.effectivePermissions.filter((p) => !oldPermissions.includes(p) && p !== familyPermission),
  ).toEqual([])
  expect(after.effectivePermissions.filter((p) => oldPermissions.includes(p)).sort()).toEqual(
    [...before.effectivePermissions].sort(),
  )
}

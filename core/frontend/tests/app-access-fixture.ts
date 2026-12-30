import { expect, type Page } from '@playwright/test'

import { preparePage } from './helpers'
export async function fixture(
  page: Page,
  theme: string,
  role = 'admin',
  writeOnly?: 'install' | 'update',
) {
  await preparePage(page, theme)
  const state = {
    count: 0,
    status: 200,
    hold: undefined as Promise<void> | undefined,
    malformed: false,
  }
  const read = 'storage.shared.read'
  const apps = ['files', 'backup', 'legacy'].map((id, i) => ({
    manifest: {
      metadata: { id, name: i === 0 ? 'Files' : 'Archive', version: '1.0.0', author: 'Example' },
      permissions: i ? [read] : [read, 'network.lan'],
      runtime: { type: 'native' },
      navigation: { icon: 'apps', colorRole: 'primary' },
    },
    grants: i === 1 ? [] : [read],
    effectivePermissions: i === 1 ? [] : [read],
    trust: i === 2 ? 'signed' : 'unsigned',
    status: i === 2 ? 'failed' : 'running',
    publisherRevoked: i === 2 || undefined,
    updateSnapshot: String(i).repeat(64),
  }))
  if (writeOnly) {
    const file = apps[0]!
    file.manifest.permissions =
      writeOnly === 'install' ? ['storage.shared.write'] : [read, 'storage.shared.write']
    file.grants = ['storage.shared.write']
    file.effectivePermissions = [...file.grants]
    await page.route('**/api/v1/apps/**', async (route) => {
      file.grants = []
      file.effectivePermissions = []
      await route.fulfill({ json: {} })
    })
  }
  await page.route('**/api/v1/session', (r) =>
    r.fulfill({ json: { id: 'fixture', username: 'Test', role } }),
  )
  await page.route('**/api/v1/apps', async (r) => {
    expect(r.request().method()).toBe('GET')
    state.count++
    await state.hold
    await r.fulfill({
      status: state.status,
      json:
        state.status === 200
          ? {
              systemApplications: [
                {
                  id: 'settings',
                  name: 'Settings',
                  route: '/settings',
                  icon: 'settings',
                  colorRole: 'primary',
                },
              ],
              applications: state.malformed
                ? [...apps.slice(0, 2), { ...apps[2], effectivePermissions: undefined }]
                : apps,
            }
          : { error: { message: 'unavailable' } },
    })
  })
  await page.goto('/settings?section=apps')
  await expect(
    page.getByRole('tabpanel').getByRole('heading', { name: 'Files', exact: true }),
  ).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return state
}

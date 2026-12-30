import { expect, type Page } from '@playwright/test'

import { preparePage } from './helpers'

export async function setupInbox(page: Page, theme: string, role = 'admin') {
  await preparePage(page, theme)
  const state = {
    role,
    revision: 'b'.repeat(64),
    status: 200,
    catalog: 200,
    requests: [] as string[],
    hold: undefined as Promise<void> | undefined,
  }
  const apps = ['Photos', 'Notes', 'Calendar', 'Music', 'Library'].map((name, i) => ({
    manifest: {
      apiVersion: 'usecloud.io/v1',
      kind: 'App',
      metadata: {
        name,
        id: name.toLowerCase(),
        author: 'Local',
        description: 'Personal ' + name.toLowerCase(),
        version: '1.2.0',
      },
      permissions: ['storage.shared.read'],
      runtime: { type: 'native' },
      navigation: { icon: 'apps', colorRole: 'primary', desktop: true, dock: true },
    },
    grants: ['storage.shared.read'],
    effectivePermissions: ['storage.shared.read'],
    status: 'running',
    trust: 'unsigned',
    digest: 'a'.repeat(64),
    updateSnapshot: 'b'.repeat(64),
    publisherRevoked: i === 4 || undefined,
  }))
  const offers = apps.slice(0, 4).map(({ manifest }, i) => ({
    manifest: {
      ...manifest,
      metadata: {
        ...manifest.metadata,
        version: ['1.10.0', '1.2.0+build', '1.1.9', '2.0.0-beta.1'][i],
      },
      permissions: [...manifest.permissions, 'notifications.send'],
    },
    digest: 'c'.repeat(64),
    sizeBytes: 4096,
    trust: 'unsigned',
  }))
  await page.route(/\/api\/v1\/(session|apps|catalog)$/, async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname.split('/').pop()!
    state.requests.push(request.method() + ' ' + path)
    if (path === 'session') return route.fulfill({ json: { role: state.role, id: 'development' } })
    if (path === 'catalog') await state.hold
    const status = path === 'catalog' ? state.catalog : state.status
    return route.fulfill({
      status,
      json:
        status !== 200
          ? { error: { message: 'Unavailable' } }
          : path === 'catalog'
            ? { source: 'local', applications: offers }
            : {
                systemApplications: [
                  {
                    id: 'home',
                    name: 'Home',
                    route: '/',
                    icon: 'home',
                    colorRole: 'primary',
                    desktop: false,
                    dock: true,
                  },
                  {
                    id: 'settings',
                    name: 'Settings',
                    route: '/settings',
                    icon: 'settings',
                    colorRole: 'secondary',
                    desktop: true,
                    dock: true,
                  },
                  {
                    id: 'store',
                    name: 'Store',
                    route: '/store',
                    icon: 'apps',
                    colorRole: 'tertiary',
                    desktop: true,
                    dock: true,
                  },
                ],
                applications: apps.map((app) => ({ ...app, updateSnapshot: state.revision })),
              },
    })
  })
  await page.goto('/store')
  await page.getByRole('button', { name: 'Installed', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Photos', exact: true })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return state
}

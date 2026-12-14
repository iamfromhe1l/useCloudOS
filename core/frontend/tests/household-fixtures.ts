import type { Page } from '@playwright/test'

// Synthetic household fixtures for the UC-081 accessibility audit. Long, realistic
// strings exercise wrapping, truncation and focus behaviour without a live backend.

export const LONG_NAME = 'Family Media Hub and Household File Archive'
export const LONG_DESCRIPTION =
  'Keep every family photo, document and video in one private place, share files with household members, and back everything up automatically without a third-party cloud.'
export const LONG_AUTHOR = 'household-local-services-collective'
export const LONG_HOSTNAME = 'household-file-server-01.internal.lan.example.com'

function syntheticManifest(id: string, name: string, description: string, author: string) {
  return {
    apiVersion: 'usecloud.io/v1',
    kind: 'App',
    metadata: { id, name, version: '1.0.0', description, author },
    platform: { minVersion: '0.1.0', hostVersion: 1 },
    runtime: { type: 'native' },
    frontend: { type: 'web-component', entry: 'frontend/index.js', element: 'usecloud-' + id },
    navigation: { desktop: true, dock: true, icon: 'apps', colorRole: 'primary' },
    permissions: ['storage.shared.read', 'storage.shared.write', 'notifications.send'],
  }
}

const sysApp = (
  id: string,
  name: string,
  route: string,
  icon: string,
  colorRole: string,
  desktop: boolean,
) => ({
  id,
  name,
  route,
  icon,
  colorRole,
  desktop,
  dock: true,
})

const systemApplications = [
  sysApp('home', 'Home', '/', 'home', 'primary', false),
  sysApp('settings', 'Settings', '/settings', 'settings', 'secondary', true),
  sysApp('store', 'Store', '/store', 'apps', 'tertiary', true),
]

// Self-contained fixture mock so the audit does not depend on route override order.
export async function mockHouseholdBackend(page: Page) {
  const longApp = syntheticManifest('family-hub', LONG_NAME, LONG_DESCRIPTION, LONG_AUTHOR)
  const json = (body: unknown) => ({ json: body })
  await page.route('**/api/v1/session', (r) =>
    r.fulfill(json({ id: 'development', username: 'development', role: 'admin' })),
  )
  await page.route('**/api/v1/apps', (r) =>
    r.fulfill(
      json({
        systemApplications,
        applications: [
          {
            manifest: longApp,
            status: 'running',
            trust: 'unsigned',
            grants: longApp.permissions,
            installedAt: '2026-10-14T00:00:00Z',
            updatedAt: '2026-10-14T00:00:00Z',
            digest: 'test-family-hub',
          },
        ],
      }),
    ),
  )
  await page.route('**/api/v1/catalog', (r) =>
    r.fulfill(
      json({
        applications: [
          { manifest: longApp, digest: 'test-family-hub', trust: 'unsigned', sizeBytes: 1024 },
        ],
        source: 'local',
      }),
    ),
  )
  await page.route('**/api/v1/system/info', (r) =>
    r.fulfill(
      json({
        hostname: LONG_HOSTNAME,
        os: { name: 'Debian GNU/Linux', version: '13' },
        kernel: { release: '6.12.111+deb13-cloud-amd64', architecture: 'x86_64' },
        uptime_seconds: 13_320,
      }),
    ),
  )
  await page.route('**/api/v1/system/resources', (r) =>
    r.fulfill(
      json({
        cpu: { logical_cores: 4, usage_percent: 12.4 },
        memory: {
          total_bytes: 8 * 1024 ** 3,
          available_bytes: 5 * 1024 ** 3,
          used_bytes: 3 * 1024 ** 3,
          usage_percent: 37.5,
        },
      }),
    ),
  )
  await page.route('**/api/v1/storage/filesystems', (r) =>
    r.fulfill(
      json({
        filesystems: [
          {
            mount_point: '/data',
            filesystem: 'ext4',
            total_bytes: 32 * 1024 ** 3,
            used_bytes: 2 * 1024 ** 3,
            available_bytes: 30 * 1024 ** 3,
            usage_percent: 6.25,
          },
        ],
      }),
    ),
  )
  await page.route('**/api/v1/notifications', (r) => r.fulfill(json({ notifications: [] })))
  // Minimal web component so activating the launcher mounts cleanly.
  await page.route('**/app-assets/family-hub/**', (r) =>
    r.fulfill({
      contentType: 'application/javascript',
      body: `class UsecloudFamilyHub extends HTMLElement {
        connectedCallback() { this.innerHTML = '<p style="padding:1rem">Family Media Hub</p>'; }
      }
      if (!customElements.get('usecloud-family-hub')) customElements.define('usecloud-family-hub', UsecloudFamilyHub);`,
    }),
  )
}

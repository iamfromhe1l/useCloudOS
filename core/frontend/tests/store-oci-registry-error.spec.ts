import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { assertShellGeometry, preparePage } from './helpers'

const manifest = {
  apiVersion: 'usecloud.io/v1',
  kind: 'App',
  metadata: {
    id: 'oci-fixture',
    name: 'OCI Fixture',
    version: '1.0.0',
    description: 'A synthetic OCI background application.',
    author: 'Fixture',
  },
  platform: { minVersion: '0.1.0', hostVersion: 1 },
  runtime: {
    type: 'container',
    image: 'fixture.invalid/app@sha256:' + 'a'.repeat(64),
    internalPort: 8080,
  },
  permissions: ['storage.app-data'],
  navigation: { desktop: true, dock: false, icon: 'apps', colorRole: 'tertiary' },
}
const candidate = { manifest, digest: 'reviewed-oci-fixture', trust: 'verified' }

async function expectAccessible(page: Page, selector: string) {
  const { violations } = await new AxeBuilder({ page })
    .include(selector)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(violations.filter(({ impact }) => impact === 'critical' || impact === 'serious')).toEqual(
    [],
  )
}

for (const theme of ['light', 'dark'] as const) {
  test(
    'OCI lifecycle error when the registry is unavailable in ' + theme,
    async ({ page }, info) => {
      test.skip(!['compact', 'desktop'].includes(info.project.name))
      await preparePage(page, theme)
      let unavailable = false
      const application = {
        ...candidate,
        status: 'running',
        grants: manifest.permissions,
        updateSnapshot: 'synthetic-installed-snapshot',
      }
      await page.route('**/api/v1/catalog', (route) =>
        route.fulfill({ json: { applications: [candidate], source: 'local' } }),
      )
      await page.route('**/api/v1/apps', (route) =>
        unavailable
          ? route.fulfill({ status: 503 })
          : route.fulfill({ json: { systemApplications: [], applications: [application] } }),
      )
      await page.route('**/api/v1/apps/oci-fixture/restart', (route) => {
        expect(route.request().method()).toBe('POST')
        unavailable = true
        return route.fulfill({
          status: 503,
          json: { error: { message: 'Application service unavailable' } },
        })
      })
      await page.goto('/store')
      await page.getByRole('link', { name: 'Manage application' }).click()
      await page.getByRole('button', { name: 'Restart', exact: true }).click()
      await expect(
        page.getByText(/Current application status could not be confirmed/),
      ).toBeVisible()
      await expect(page.getByRole('button', { name: 'Stop', exact: true })).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Restart', exact: true })).toHaveCount(0)
      await assertShellGeometry(page)
      await expectAccessible(page, '[data-app-window]')
      if (process.env.USECLOUD_OCI_EVIDENCE) {
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({
          path: resolve(
            process.env.USECLOUD_OCI_EVIDENCE,
            'oci-lifecycle-unconfirmed-' + info.project.name + '-' + theme + '.png',
          ),
          animations: 'disabled',
        })
      }
    },
  )
}

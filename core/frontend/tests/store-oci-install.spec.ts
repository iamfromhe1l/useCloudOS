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
// Core registers a failed start with this generic lastError, not the engine's diagnostic.
const diagnostic = 'Application service failed to start'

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
  for (const status of ['failed', 'running'] as const) {
    test('OCI install ' + status + ' in ' + theme, async ({ page }, info) => {
      test.skip(!['compact', 'desktop'].includes(info.project.name))
      await preparePage(page, theme)
      let installed = false
      let installs = 0
      let removals = 0
      const application = {
        ...candidate,
        status,
        grants: manifest.permissions,
        installedAt: '2026-10-14T00:00:00Z',
        updatedAt: '2026-10-14T00:00:00Z',
        updateSnapshot: 'synthetic-installed-snapshot',
        lastError: status === 'failed' ? diagnostic : undefined,
      }
      await page.route('**/api/v1/catalog', (route) =>
        route.fulfill({ json: { applications: [candidate], source: 'local' } }),
      )
      await page.route('**/api/v1/apps', (route) =>
        route.fulfill({
          json: { systemApplications: [], applications: installed ? [application] : [] },
        }),
      )
      await page.route('**/api/v1/catalog/oci-fixture/install?*', (route) => {
        const query = new URL(route.request().url()).searchParams
        expect(route.request().method()).toBe('POST')
        expect(query.get('confirm')).toBe('1')
        expect(query.get('digest')).toBe(candidate.digest)
        installs++
        installed = true
        return route.fulfill({ status: 201, json: application })
      })
      await page.route('**/api/v1/apps/oci-fixture?*', (route) => {
        expect(route.request().method()).toBe('DELETE')
        const query = new URL(route.request().url()).searchParams
        expect(query.get('confirm')).toBe('1')
        expect(query.has('purgeData')).toBe(false)
        removals++
        installed = false
        return route.fulfill({ status: 204 })
      })
      const screenshot = async (name: string) => {
        if (process.env.USECLOUD_OCI_EVIDENCE) {
          await page.evaluate(() => document.fonts.ready)
          await page.screenshot({
            path: resolve(
              process.env.USECLOUD_OCI_EVIDENCE,
              name + '-' + info.project.name + '-' + theme + '.png',
            ),
            animations: 'disabled',
          })
        }
      }
      await page.goto('/store')
      const card = page.locator('[data-catalog-app="oci-fixture"]')
      await card.getByRole('button', { name: 'Install', exact: true }).click()
      const confirm = page.getByRole('dialog', { name: 'Install OCI Fixture' })
      await confirm.getByRole('button', { name: 'Confirm and grant requested permissions' }).click()
      await expect(confirm).toBeHidden()
      const manage = card.getByRole('link', { name: 'Manage application' })
      await expect(manage).toBeVisible()
      await expect(card.getByText(status, { exact: true })).toBeVisible()
      await expect(card.getByRole('button', { name: 'Install', exact: true })).toHaveCount(0)
      await expect(card.getByRole('link', { name: 'Open', exact: true })).toHaveCount(0)
      if (status === 'failed') {
        await expect(card.getByText(diagnostic)).toBeVisible()
      } else {
        await expect(card.getByText(diagnostic)).toHaveCount(0)
      }
      expect(installs).toBe(1)
      await assertShellGeometry(page)
      await screenshot('oci-' + status)
      await expectAccessible(page, '[data-app-window]')
      await expect(manage).toBeFocused()

      await manage.press('Enter')
      await expect(page).toHaveURL(/\/settings\?section=apps$/)
      const entry = page.getByRole('heading', { name: 'OCI Fixture' }).locator('..').locator('..')
      await expect(entry.getByRole('link', { name: 'Open' })).toHaveCount(0)
      await expect(entry.getByText(status, { exact: true })).toBeVisible()
      if (status === 'failed') await expect(entry.getByText(diagnostic)).toBeVisible()
      await assertShellGeometry(page)
      await screenshot('oci-managed-' + status)
      await expectAccessible(page, '[data-app-window]')
      const uninstall = entry.getByRole('button', { name: 'Uninstall' })
      await uninstall.focus()
      await uninstall.press('Enter')
      const removal = page.getByRole('dialog', { name: 'Remove OCI Fixture?' })
      await expect(removal.getByRole('checkbox')).not.toBeChecked()
      await expectAccessible(page, '[role="dialog"]')
      await expect(removal.getByRole('button', { name: 'Cancel' })).toBeFocused()
      await removal.press('Escape')
      await expect(removal).toBeHidden()
      await expect(uninstall).toBeFocused()
      await uninstall.press('Enter')
      await expect(removal).toBeVisible()
      await screenshot('oci-remove-' + status)
      await removal.getByRole('button', { name: 'Confirm removal' }).click()
      await expect(page.getByRole('heading', { name: 'OCI Fixture' })).toHaveCount(0)
      expect(removals).toBe(1)
    })
  }
}

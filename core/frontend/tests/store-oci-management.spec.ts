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

function gate() {
  let release!: () => void
  const promise = new Promise<void>((done) => {
    release = done
  })
  return { promise, release }
}

async function capture(page: Page, name: string, project: string, theme: string) {
  if (!process.env.USECLOUD_OCI_EVIDENCE) return
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({
    path: resolve(process.env.USECLOUD_OCI_EVIDENCE, name + '-' + project + '-' + theme + '.png'),
    animations: 'disabled',
  })
}

for (const theme of ['light', 'dark'] as const) {
  test('OCI lifecycle controls and failure in ' + theme, async ({ page }, info) => {
    test.skip(!['compact', 'desktop'].includes(info.project.name))
    test.setTimeout(60_000)
    await preparePage(page, theme)
    const application = {
      ...candidate,
      status: 'stopped',
      grants: manifest.permissions,
      installedAt: '2026-10-14T00:00:00Z',
      updatedAt: '2026-10-14T00:00:00Z',
      updateSnapshot: 'synthetic-installed-snapshot',
    }
    const actions: string[] = []
    const startGate = gate()
    let rejectRestart = false
    await page.route('**/api/v1/catalog', (route) =>
      route.fulfill({ json: { applications: [candidate], source: 'local' } }),
    )
    await page.route('**/api/v1/apps', (route) =>
      route.fulfill({ json: { systemApplications: [], applications: [application] } }),
    )
    await page.route('**/api/v1/apps/oci-fixture/start', async (route) => {
      expect(route.request().method()).toBe('POST')
      actions.push('start')
      await startGate.promise
      application.status = 'running'
      return route.fulfill({ status: 204 })
    })
    await page.route('**/api/v1/apps/oci-fixture/stop', (route) => {
      expect(route.request().method()).toBe('POST')
      actions.push('stop')
      application.status = 'stopped'
      return route.fulfill({ status: 204 })
    })
    await page.route('**/api/v1/apps/oci-fixture/restart', (route) => {
      expect(route.request().method()).toBe('POST')
      actions.push('restart')
      if (rejectRestart) {
        application.status = 'failed'
        return route.fulfill({
          status: 503,
          json: { error: { message: 'Application service unavailable', code: 'REQUEST_FAILED' } },
        })
      }
      application.status = 'running'
      return route.fulfill({ status: 204 })
    })
    await page.goto('/store')
    await page.getByRole('link', { name: 'Manage application' }).click()
    // The application card is the closest section to its own heading, not the
    // encompassing Settings Apps section that also contains this heading.
    const entry = page
      .getByRole('heading', { name: 'OCI Fixture', exact: true, level: 3 })
      .locator('xpath=ancestor::section[1]')
    const start = entry.getByRole('button', { name: 'Start', exact: true })
    const stop = entry.getByRole('button', { name: 'Stop', exact: true })
    const restart = entry.getByRole('button', { name: 'Restart', exact: true })
    await expect(entry.getByText('stopped', { exact: true })).toBeVisible()
    await expect(start).toBeEnabled()
    await expect(restart).toBeEnabled()
    await expect(stop).toHaveCount(0)
    await expect(entry.getByRole('link', { name: 'Open' })).toHaveCount(0)
    await assertShellGeometry(page)
    await expectAccessible(page, '[data-app-window]')
    await capture(page, 'oci-lifecycle-stopped', info.project.name, theme)
    await start.click()
    await expect(start).toBeDisabled()
    await expect(restart).toBeDisabled()
    await expect(entry.getByRole('button', { name: 'Uninstall' })).toBeDisabled()
    await capture(page, 'oci-lifecycle-pending', info.project.name, theme)
    startGate.release()
    await expect(entry.getByText('running', { exact: true })).toBeVisible()
    await expect(stop).toBeEnabled()
    await expect(start).toHaveCount(0)
    await stop.click()
    await expect(entry.getByText('stopped', { exact: true })).toBeVisible()
    await expect(start).toBeEnabled()
    await restart.click()
    await expect(entry.getByText('running', { exact: true })).toBeVisible()
    await expect(restart).toBeEnabled()
    await expect(stop).toBeEnabled()
    await capture(page, 'oci-lifecycle-running', info.project.name, theme)
    rejectRestart = true
    await restart.click()
    await expect(entry.getByText('Application service unavailable')).toBeVisible()
    await expect(entry.getByText('failed', { exact: true })).toBeVisible()
    await expect(restart).toBeEnabled()
    await expect(start).toBeEnabled()
    await expect(stop).toHaveCount(0)
    await expectAccessible(page, '[data-app-window]')
    await capture(page, 'oci-lifecycle-error', info.project.name, theme)
    expect(actions).toEqual(['start', 'stop', 'restart', 'restart'])
  })

  test('OCI package update review, rejection and success in ' + theme, async ({ page }, info) => {
    test.skip(!['compact', 'desktop'].includes(info.project.name))
    test.setTimeout(90_000)
    await preparePage(page, theme)
    const next = {
      ...manifest,
      metadata: { ...manifest.metadata, version: '2.0.0' },
      runtime: { ...manifest.runtime, image: 'fixture.invalid/app@sha256:' + 'b'.repeat(64) },
      permissions: [...manifest.permissions, 'notifications.send'],
    }
    const target = { manifest: next, trust: 'verified', digest: 'reviewed-next-oci-fixture' }
    let applied = false
    let submissions = 0
    const updateGate = gate()
    await page.route('**/api/v1/catalog', (route) =>
      route.fulfill({ json: { source: 'local', applications: [target] } }),
    )
    await page.route('**/api/v1/apps', (route) =>
      route.fulfill({
        json: {
          systemApplications: [],
          applications: [
            {
              ...(applied ? target : candidate),
              status: 'running',
              grants: applied ? next.permissions : manifest.permissions,
              installedAt: '2026-10-14T00:00:00Z',
              updatedAt: '2026-10-14T00:00:00Z',
              updateSnapshot: applied ? 'next-oci-snapshot' : 'reviewed-oci-snapshot',
            },
          ],
        },
      }),
    )
    await page.route('**/api/v1/catalog/oci-fixture/update?*', async (route) => {
      expect(route.request().method()).toBe('POST')
      const url = new URL(route.request().url())
      expect(url.searchParams.get('confirm')).toBe('1')
      expect(url.searchParams.get('digest')).toBe(target.digest)
      expect(url.searchParams.get('expectedSnapshot')).toBe('reviewed-oci-snapshot')
      expect(url.searchParams.get('attempt')).toMatch(/^[0-9a-f-]{36}$/)
      submissions++
      if (submissions === 1)
        return route.fulfill({
          status: 409,
          json: { error: { code: 'UPDATE_REJECTED', message: 'Synthetic update refusal' } },
        })
      await updateGate.promise
      applied = true
      return route.fulfill({ status: 204 })
    })
    await page.goto('/store')
    const card = page.locator('[data-catalog-app="oci-fixture"]')
    const update = card.getByRole('button', { name: 'Update', exact: true })
    const dialog = page.getByRole('dialog', { name: 'Update OCI Fixture' })
    const confirm = dialog.getByRole('button', { name: 'Confirm and grant requested permissions' })
    await expect(card.getByText('Installed 1.0.0 · Update available 2.0.0')).toBeVisible()
    await update.click()
    await expect(confirm).toBeEnabled()
    await expect(dialog.getByText(/Installed version 1.0.0.*Target version 2.0.0/)).toBeVisible()
    await expect(dialog.getByText(/NEW access/)).toBeVisible()
    await expectAccessible(page, '[role="dialog"]')
    await capture(page, 'oci-update-review', info.project.name, theme)
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(update).toBeFocused()
    expect(submissions).toBe(0)
    await update.press('Enter')
    await expect(confirm).toBeEnabled()
    await confirm.click()
    await expect(dialog.getByText('The update was not applied.', { exact: false })).toBeVisible()
    await expect(card.getByText('Installed 1.0.0 · Update available 2.0.0')).toBeVisible()
    await expectAccessible(page, '[role="dialog"]')
    await capture(page, 'oci-update-rejected', info.project.name, theme)
    await dialog.getByRole('button', { name: 'Review current package' }).click()
    await expect(dialog.getByText('Review this package before confirming again.')).toBeVisible()
    expect(submissions).toBe(1)
    await expect(confirm).toBeEnabled()
    await confirm.click()
    await expect(dialog.getByText('Updating application…', { exact: true })).toBeVisible()
    await expect(confirm).toBeDisabled()
    await capture(page, 'oci-update-pending', info.project.name, theme)
    updateGate.release()
    await expect(dialog.getByText('Update complete. Installed version 2.0.0.')).toBeVisible()
    await expectAccessible(page, '[role="dialog"]')
    await capture(page, 'oci-update-success', info.project.name, theme)
    await dialog.getByRole('button', { name: 'Close', exact: true }).click()
    const manage = card.getByRole('link', { name: 'Manage application' })
    await expect(manage).toBeFocused()
    await expect(update).toHaveCount(0)
    await expect(card.getByText('running', { exact: true })).toBeVisible()
    await manage.press('Enter')
    await expect(page.getByText('2.0.0 · container')).toBeVisible()
    await assertShellGeometry(page)
    expect(submissions).toBe(2)
  })
}

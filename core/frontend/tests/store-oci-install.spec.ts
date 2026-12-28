import './store-install-focus.cases'
import './store-receipt-guards.cases'

import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { assertShellGeometry, preparePage } from './helpers'
import { candidate, diagnostic, manifest } from './store-oci-install.fixture'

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

for (const theme of ['light', 'dark'] as const) {
  test(
    'lost first-install response requires a private receipt and a fresh read in ' + theme,
    async ({ page }, info) => {
      test.skip(!['compact', 'desktop'].includes(info.project.name))
      await preparePage(page, theme)
      const pkg = { ...candidate, digest: 'c'.repeat(64) }
      let posted = 0,
        attempt = '',
        record = 'unknown',
        reads = 0,
        listed = false,
        unavailable = false
      let release!: () => void
      const held = new Promise<void>((done) => {
        release = done
      })
      await page.route('**/api/v1/catalog', (route) =>
        route.fulfill({ json: { applications: [pkg], source: 'local' } }),
      )
      await page.route('**/api/v1/apps', (route) => {
        expect(route.request().method()).toBe('GET')
        if (unavailable) return route.fulfill({ status: 503, json: {} })
        return route.fulfill({
          json: {
            systemApplications: [],
            applications: listed
              ? [{ ...pkg, status: 'failed', grants: manifest.permissions, lastError: diagnostic }]
              : [],
          },
        })
      })
      await page.route('**/api/v1/catalog/oci-fixture/install?*', (route) => {
        posted++
        expect(route.request().method()).toBe('POST')
        const q = new URL(route.request().url()).searchParams
        expect(q.get('digest')).toBe(pkg.digest)
        expect(q.get('confirm')).toBe('1')
        attempt = q.get('attempt') ?? ''
        expect(attempt).toMatch(/^[a-f0-9-]{36}$/)
        listed = true
        return theme === 'dark'
          ? route.abort('connectionreset')
          : route.fulfill({ status: 503, json: {} })
      })
      await page.route('**/api/v1/apps/oci-fixture/install-attempt/**', async (route) => {
        expect(route.request().method()).toBe('GET')
        const url = new URL(route.request().url())
        expect(url.pathname).toBe('/api/v1/apps/oci-fixture/install-attempt/' + attempt)
        expect(url.search).toBe('?digest=' + pkg.digest)
        if (++reads === 1) await held
        return route.fulfill({ status: record === 'offline' ? 503 : 200, json: { result: record } })
      })
      await page.goto('/store')
      const card = page.locator('[data-catalog-app="oci-fixture"]')
      await card.getByRole('button', { name: 'Install', exact: true }).press('Enter')
      const dialog = page.getByRole('dialog')
      const submit = dialog.getByRole('button', { name: /Confirm and grant/ })
      await submit.press('Enter')
      await expect(dialog.getByText(/Installation outcome unconfirmed/)).toBeVisible()
      if (theme === 'light')
        await expect(dialog.getByRole('alert')).toContainText('Service is temporarily unavailable')
      await expect(submit).toHaveCount(0)
      await expect(dialog.getByRole('button', { name: 'Check installation' })).toBeFocused()
      expect(
        await page.evaluate(() =>
          Object.keys(sessionStorage)
            .filter((key) => key.startsWith('usecloud:install:'))
            .join(''),
        ),
      ).not.toContain('development')
      await page.route('**/api/v1/session', (route) =>
        route.fulfill({ json: { id: 'different', role: 'admin', username: 'second' } }),
      )
      await page.reload()
      await expect(card.getByRole('link', { name: 'Manage application' })).toBeVisible()
      await expect(card.getByRole('button', { name: 'Check installation' })).toHaveCount(0)
      await page.unroute('**/api/v1/session')
      await page.reload()
      await card.getByRole('button', { name: 'Check installation' }).press('Enter')
      const check = dialog.getByRole('button', { name: 'Check installation' })
      await expect(check).toBeFocused()
      await check.press('Enter')
      await expect(dialog.getByText('Checking installation…')).toBeVisible()
      await page.keyboard.press('Enter')
      release()
      await expect(dialog.getByText(/no confirmed registration/)).toBeVisible()
      expect(reads).toBe(1)
      record = 'offline'
      await check.press('Enter')
      await expect(dialog.getByText(/record unavailable/)).toBeVisible()
      record = 'registered'
      unavailable = true
      await check.press('Enter')
      await expect(dialog.getByText(/current registry could not be confirmed/)).toBeVisible()
      unavailable = false
      await check.press('Enter')
      await expect(dialog.getByText(/Startup or trust checks failed/)).toBeVisible()
      await expect(check).toBeFocused()
      await expect(submit).toHaveCount(0)
      await expectAccessible(page, '[role="dialog"]')
      if (process.env.USECLOUD_RECEIPT_EVIDENCE)
        await page.screenshot({
          path: resolve(
            process.env.USECLOUD_RECEIPT_EVIDENCE,
            info.project.name + '-' + theme + '.png',
          ),
          animations: 'disabled',
        })
      await expect(dialog.getByText('Registered', { exact: true })).toBeVisible()
      const enlarged = await page.addStyleTag({ content: 'html {font-size:200%}' })
      expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
      await enlarged.evaluate((node) => (node as HTMLElement).remove())
      await page.keyboard.press('Escape')
      await expect(card.getByRole('link', { name: 'Manage application' })).toBeFocused()
      expect(posted).toBe(1)
      expect(reads).toBe(4)
    },
  )
}

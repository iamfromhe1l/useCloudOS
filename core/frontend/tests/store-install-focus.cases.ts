import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { preparePage } from './helpers'
import { candidate, manifest } from './store-oci-install.fixture'

// Hold observer delivery, not the mutation promise. The confirmed registry
// response is already in the cache when Radix returns focus to the card.
async function holdNotifications(page: Page) {
  await page.evaluate(
    async (url) => (await import(url)).holdNotifications(),
    '/tests/store-focus-scheduler.ts',
  )
}

for (const theme of ['light', 'dark']) {
  for (const mode of ['list', 'detail', 'move']) {
    const moved = mode === 'move'
    const detail = mode === 'detail'
    test(
      (moved ? 'Keyboard left fallback ' : detail ? 'Detail focus ' : 'Late Manage focus ') + theme,
      async ({ page }, info) => {
        await preparePage(page, theme)
        let posts = 0
        let release!: () => void
        const gate = new Promise<void>((resolve) => {
          release = resolve
        })
        const app = { ...candidate, status: 'running', grants: manifest.permissions }
        await page.route('**/api/v1/catalog', (r) =>
          r.fulfill({ json: { applications: [candidate], source: 'local' } }),
        )
        await page.route('**/api/v1/apps', async (r) => {
          if (posts) await gate
          return r.fulfill({ json: { systemApplications: [], applications: posts ? [app] : [] } })
        })
        await page.route('**/api/v1/catalog/oci-fixture/install?*', (r) => {
          expect(r.request().method()).toBe('POST')
          posts++
          return r.fulfill({ status: 201, json: app })
        })
        await page.goto('/store')
        const card = page.locator('[data-catalog-app="oci-fixture"]')
        const details = card.locator('[data-catalog-details]')
        const manage = card.getByRole('link', { name: 'Manage application' })
        if (detail) await details.press('Enter')
        await card.getByRole('button', { name: 'Install', exact: true }).press('Enter')
        const dialog = page.getByRole('dialog', { name: 'Install OCI Fixture' })
        const registry = page.waitForRequest(
          (r) => posts === 1 && new URL(r.url()).pathname === '/api/v1/apps',
        )
        await dialog
          .getByRole('button', { name: 'Confirm and grant requested permissions' })
          .press('Enter')
        await registry
        await expect(dialog).toBeVisible()
        await holdNotifications(page)
        release()
        await expect(dialog).toBeHidden()
        await expect(detail ? card : details).toBeFocused()
        await expect(manage).toHaveCount(0)
        if (moved) {
          await page.keyboard.press('Shift+Tab')
          await expect(details).not.toBeFocused()
          await page.keyboard.press('Tab')
          await expect(details).toBeFocused()
        }
        await page.evaluate(() => {
          window.dispatchEvent(new Event('release-observers'))
        })
        await expect(manage).toBeVisible()
        if (moved) {
          await expect(details).toBeFocused()
          expect(posts).toBe(1)
          return
        }
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({ path: info.outputPath('focus.png'), animations: 'disabled' })
        expect(posts).toBe(1)
        await expect(manage).toBeFocused()
        await expect(manage).toBeInViewport()
        const { violations } = await new AxeBuilder({ page }).include('[data-app-window]').analyze()
        expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual(
          [],
        )
        await expect(manage).toBeFocused()
      },
    )
  }
}

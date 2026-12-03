import { readFile } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { parse } from 'yaml'

import { assertShellGeometry, preparePage } from './helpers'

async function mockCatalog(page: Page) {
  const candidates = await Promise.all(
    ['containers', 'files'].map(async (id) => ({
      manifest: parse(
        await readFile(
          new URL(`../../../apps/${id}/manifest/manifest.yaml`, import.meta.url),
          'utf8',
        ),
      ),
      digest: `test-${id}`,
      trust: 'unsigned',
    })),
  )
  await page.route('**/api/v1/catalog', (route) =>
    route.fulfill({ json: { applications: candidates, source: 'local' } }),
  )
}

test('Store filters catalog entries without losing the search on Back', async ({ page }) => {
  const mode = process.env.USECLOUD_STORE_THEME === 'light' ? 'light' : 'dark'
  await preparePage(page, mode)
  await mockCatalog(page)
  await page.goto('/store')
  const search = page.getByRole('textbox', { name: 'Search applications' })
  const installed = page.getByRole('button', { name: 'Installed', exact: true })
  const containers = page.locator('[data-catalog-app="containers"]')
  const files = page.locator('[data-catalog-app="files"]')

  await expect(containers).toHaveCount(1)
  await expect(files).toBeVisible()
  await installed.click()
  await expect(installed).toHaveAttribute('aria-pressed', 'true')
  await expect(files).toHaveCount(0)
  await search.fill('  CONTAINERS  ')
  await containers.getByRole('button', { name: /Containers/i }).click()
  await expect(page.getByText('Requested access', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'All applications' }).click()
  await expect(search).toHaveValue('  CONTAINERS  ')
  await expect(installed).toHaveAttribute('aria-pressed', 'true')
  await expect(containers.getByRole('link', { name: 'Open' })).toBeVisible()
  await expect(files).toHaveCount(0)
  await assertShellGeometry(page)
  if (process.env.USECLOUD_STORE_EVIDENCE === '1') {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({
      path: test.info().outputPath(`store-installed-${mode}.png`),
      animations: 'disabled',
    })
  }
  const { violations } = await new AxeBuilder({ page })
    .include('[data-app-window]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(violations.filter(({ impact }) => impact === 'critical' || impact === 'serious')).toEqual(
    [],
  )
})

test('Store keeps All usable while the installed registry fails and recovers', async ({ page }) => {
  await preparePage(page, 'dark')
  await mockCatalog(page)
  let recover = false
  let releaseInitial: () => void = () => {}
  const initial = new Promise<void>((resolve) => {
    releaseInitial = resolve
  })
  await page.route('**/api/v1/apps', async (route) => {
    await initial
    if (recover) return route.fallback()
    await route.fulfill({
      status: 503,
      json: { error: { code: 'UNAVAILABLE', message: 'Registry unavailable' } },
    })
  })

  try {
    await page.goto('/store')
    await expect(page.locator('[data-catalog-app="files"]')).toBeVisible()
    await page.getByRole('button', { name: 'Installed', exact: true }).click()
    await expect(page.getByRole('status', { name: 'Loading installed applications' })).toBeVisible()
    await expect(page.getByText('No installed applications in the catalog')).toHaveCount(0)
  } finally {
    releaseInitial()
  }

  const retry = page.getByRole('button', { name: 'Retry installed apps' })
  await expect(retry).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText('No installed applications in the catalog')).toHaveCount(0)
  await page.getByRole('button', { name: 'All apps', exact: true }).click()
  await expect(page.locator('[data-catalog-app="files"]')).toBeVisible()
  await page.getByRole('button', { name: 'Installed', exact: true }).click()
  await expect(retry).toBeVisible({ timeout: 15_000 })
  recover = true
  await retry.click()
  await expect(
    page.locator('[data-catalog-app="containers"]').getByRole('link', { name: 'Open' }),
  ).toBeVisible()
  await expect(page.locator('[data-catalog-app="files"]')).toHaveCount(0)
  await expect(retry).toHaveCount(0)
})

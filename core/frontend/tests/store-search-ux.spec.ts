import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { parse } from 'yaml'

import { assertShellGeometry, preparePage } from './helpers'
import { registerStoreStaleEmptyTests } from './store-stale-empty-cases'

const mode = process.env.USECLOUD_STORE_THEME === 'light' ? 'light' : 'dark'
const evidenceEnabled = process.env.USECLOUD_STORE_SEARCH_UX_EVIDENCE === '1'
const evidenceDir = fileURLToPath(
  new URL('../../../docs/design/evidence/store-search-ux/', import.meta.url),
)

async function mockCatalog(page: Page, state: { unavailable?: boolean; empty?: boolean } = {}) {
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
    state.unavailable
      ? route.fulfill({
          status: 503,
          json: { error: { code: 'UNAVAILABLE', message: 'Catalog unavailable' } },
        })
      : route.fulfill({ json: { applications: state.empty ? [] : candidates, source: 'local' } }),
  )
}

async function captureEvidence(page: Page, scenario: string) {
  if (!evidenceEnabled) return
  await mkdir(evidenceDir, { recursive: true })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({
    path: join(evidenceDir, `${scenario}-${test.info().project.name}-${mode}.png`),
    animations: 'disabled',
  })
}

async function runAxe(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .include('[data-app-window]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(violations.filter(({ impact }) => impact === 'critical' || impact === 'serious')).toEqual(
    [],
  )
}

test('Store search clears explicitly, restores focus and the catalog count', async ({ page }) => {
  await preparePage(page, mode)
  await mockCatalog(page)
  await page.goto('/store')
  const search = page.getByRole('textbox', { name: 'Search applications' })
  const clear = page.getByRole('button', { name: 'Clear search' })
  const counter = page.locator('[data-catalog-count]')

  await expect(counter).toHaveText('2 apps')
  await expect(clear).toHaveCount(0)

  await search.fill('containers')
  await expect(clear).toBeVisible()
  await expect(counter).toHaveText('1 result for "containers"')
  await captureEvidence(page, 'clear-search')

  await search.fill('zzz')
  await expect(page.getByText('No matching applications')).toBeVisible()
  await expect(counter).toHaveText('No results for "zzz"')

  await search.focus()
  await page.keyboard.press('Tab')
  await expect(clear).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(search).toHaveValue('')
  await expect(search).toBeFocused()
  await expect(page.getByText('No matching applications')).toHaveCount(0)
  await expect(counter).toHaveText('2 apps')
  await assertShellGeometry(page)
  await runAxe(page)
})

test('Store counter reflects search results and the installed filter', async ({ page }) => {
  await preparePage(page, mode)
  await mockCatalog(page)
  await page.goto('/store')
  const search = page.getByRole('textbox', { name: 'Search applications' })
  const counter = page.locator('[data-catalog-count]')

  await expect(counter).toHaveText('2 apps')
  await search.fill('containers')
  await expect(counter).toHaveText('1 result for "containers"')

  await page.getByRole('button', { name: 'Installed' }).click()
  await expect(counter).toHaveText('1 result for "containers"')

  await page.getByRole('button', { name: 'Clear search' }).click()
  await expect(counter).toHaveText('1 installed app')
  await captureEvidence(page, 'installed-filter')
  await runAxe(page)
})

test('Store keeps stale results and hides the count when a catalog refresh fails', async ({
  page,
}) => {
  await preparePage(page, mode)
  const state = { unavailable: false }
  await mockCatalog(page, state)
  await page.goto('/store')
  const counter = page.locator('[data-catalog-count]')
  await expect(counter).toHaveText('2 apps')

  state.unavailable = true
  await page.clock.setFixedTime(new Date('2026-10-14T20:43:10Z'))
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))

  const alert = page.getByRole('alert')
  await expect(alert).toContainText('Could not refresh the catalog', { timeout: 15_000 })
  await expect(alert).toContainText('Showing last known results.')
  await expect(counter).toHaveCount(0)
  await expect(page.locator('[data-catalog-app="containers"]')).toBeVisible()
  await expect(page.locator('[data-catalog-app="files"]')).toBeVisible()
  await captureEvidence(page, 'stale-refresh')
  await assertShellGeometry(page)
  await runAxe(page)
})

test('Store retry restores the catalog and returns focus to the search field', async ({ page }) => {
  await preparePage(page, mode)
  const state = { unavailable: false }
  await mockCatalog(page, state)
  await page.goto('/store')
  const search = page.getByRole('textbox', { name: 'Search applications' })
  const counter = page.locator('[data-catalog-count]')

  await search.fill('containers')
  await expect(counter).toHaveText('1 result for "containers"')

  state.unavailable = true
  await page.clock.setFixedTime(new Date('2026-10-14T20:43:10Z'))
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await expect(page.getByRole('alert')).toContainText('Could not refresh the catalog', {
    timeout: 15_000,
  })

  state.unavailable = false
  await page.getByRole('button', { name: 'Retry', exact: true }).click()
  await expect(counter).toHaveText('1 result for "containers"')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(search).toHaveValue('containers')
  await expect(search).toBeFocused()
  await captureEvidence(page, 'retry-focus')
  await assertShellGeometry(page)
  await runAxe(page)
})

registerStoreStaleEmptyTests(mode, mockCatalog, runAxe)

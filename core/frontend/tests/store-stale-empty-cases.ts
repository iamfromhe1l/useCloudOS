import { expect, type Page, test } from '@playwright/test'

import { assertShellGeometry, preparePage } from './helpers'

async function captureHonestEmpty(page: Page, state: string) {
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({
    path: test.info().outputPath(state + '.png'),
    animations: 'disabled',
  })
}

export function registerStoreStaleEmptyTests(
  mode: 'light' | 'dark',
  mockCatalog: (page: Page, state?: { unavailable?: boolean; empty?: boolean }) => Promise<void>,
  runAxe: (page: Page) => Promise<void>,
) {
  test('Store distinguishes last known zero matches and empty catalog from confirmed emptiness', async ({
    page,
  }) => {
    await preparePage(page, mode)
    const state = { unavailable: false, empty: false }
    await mockCatalog(page, state)
    await page.goto('/store')
    const search = page.getByRole('textbox', { name: 'Search applications' })
    const counter = page.locator('[data-catalog-count]')
    await expect(counter).toHaveText('2 apps')
    await search.fill('zzz')
    await expect(page.getByText('No matching applications')).toBeVisible()
    await expect(counter).toHaveText('No results for "zzz"')

    state.unavailable = true
    await page.clock.setFixedTime(new Date('2026-10-14T20:43:10Z'))
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
    await expect(page.getByText('No matches in last known results')).toBeVisible({
      timeout: 15_000,
    })
    await expect(page.getByText('No matching applications')).toHaveCount(0)
    await expect(counter).toHaveCount(0)
    await expect(search).toBeFocused()
    await captureHonestEmpty(page, 'stale-search')
    await assertShellGeometry(page)
    await runAxe(page)

    state.unavailable = false
    const retry = page.getByRole('button', { name: 'Retry', exact: true })
    await retry.focus()
    await page.keyboard.press('Enter')
    await expect(counter).toHaveText('No results for "zzz"')
    await expect(page.getByText('No matching applications')).toBeVisible()
    await expect(search).toBeFocused()
    await page.getByRole('button', { name: 'Clear search' }).click()
    await expect(counter).toHaveText('2 apps')

    state.empty = true
    await page.clock.setFixedTime(new Date('2026-10-14T20:43:20Z'))
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
    await expect(page.getByText('Local catalog is empty')).toBeVisible()
    state.unavailable = true
    await page.clock.setFixedTime(new Date('2026-10-14T20:43:30Z'))
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
    await expect(page.getByText('No apps in last known results')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByText('Local catalog is empty')).toHaveCount(0)
    await expect(counter).toHaveCount(0)
    await captureHonestEmpty(page, 'stale-empty-catalog')
    await assertShellGeometry(page)
    await runAxe(page)
    state.unavailable = false
    await retry.click()
    await expect(page.getByText('Local catalog is empty')).toBeVisible()
    await expect(counter).toHaveText('No applications in the catalog')
    await expect(search).toBeFocused()
    await captureHonestEmpty(page, 'recovered-empty-catalog')
  })

  test('Store does not assert current zero installed matches after registry failure', async ({
    page,
  }) => {
    await preparePage(page, mode)
    await mockCatalog(page)
    let unavailable = false
    let hold: Promise<void> | undefined
    await page.route('**/api/v1/apps', async (route) => {
      if (unavailable)
        return route.fulfill({
          status: 503,
          json: { error: { message: 'Synthetic registry unavailable' } },
        })
      if (hold) await hold
      return route.fallback()
    })
    await page.goto('/store')
    const search = page.getByRole('textbox', { name: 'Search applications' })
    const counter = page.locator('[data-catalog-count]')
    await expect(counter).toHaveText('2 apps')
    await page.getByRole('button', { name: 'Installed', exact: true }).click()
    await search.fill('zzz')
    await expect(counter).toHaveText('No results for "zzz"')
    unavailable = true
    await page.clock.setFixedTime(new Date('2026-10-14T20:43:10Z'))
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
    await expect(page.getByText('No matches in last known results')).toBeVisible({
      timeout: 15_000,
    })
    await expect(page.getByText('No matching applications')).toHaveCount(0)
    await expect(counter).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Retry installed apps' })).toBeVisible()
    await captureHonestEmpty(page, 'stale-installed-search')
    await assertShellGeometry(page)
    await runAxe(page)
    const retry = page.getByRole('button', { name: 'Retry installed apps' })
    const installed = page.getByRole('button', { name: 'Installed', exact: true })
    unavailable = false
    await retry.focus()
    await page.keyboard.press('Enter')
    await expect(counter).toHaveText('No results for "zzz"')
    await expect(page.getByText('No matching applications')).toBeVisible()
    await expect(installed).toHaveAttribute('aria-pressed', 'true')
    await expect(search).toHaveValue('zzz')
    await expect(search).toBeFocused()
    await captureHonestEmpty(page, 'recovered-installed-search')

    // A second, delayed explicit retry must not steal focus after the user moves it.
    unavailable = true
    await page.clock.setFixedTime(new Date('2026-10-14T20:43:20Z'))
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
    await expect(retry).toBeVisible()
    unavailable = false
    let release!: () => void
    hold = new Promise<void>((resolve) => {
      release = resolve
    })
    try {
      await retry.click()
      await expect(page.getByRole('button', { name: 'Retrying…' })).toBeDisabled()
      await installed.click()
      await expect(installed).toBeFocused()
    } finally {
      release()
      hold = undefined
    }
    await expect(counter).toHaveText('No results for "zzz"')
    await expect(installed).toBeFocused()

    unavailable = true
    await page.clock.setFixedTime(new Date('2026-10-14T20:43:30Z'))
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
    await expect(retry).toBeVisible()
    await page.getByRole('button', { name: 'All apps' }).click()
    await expect(counter).toHaveText('No results for "zzz"')
    await expect(page.getByText('No matching applications')).toBeVisible()
    await expect(search).toHaveValue('zzz')
  })

  test('Store keeps installed empty results unknown until both failed sources recover', async ({
    page,
  }) => {
    await preparePage(page, mode)
    const catalog = { unavailable: false }
    await mockCatalog(page, catalog)
    let registryUnavailable = false
    await page.route('**/api/v1/apps', (route) =>
      registryUnavailable
        ? route.fulfill({
            status: 503,
            json: { error: { message: 'Synthetic registry unavailable' } },
          })
        : route.fallback(),
    )
    await page.goto('/store')
    const search = page.getByRole('textbox', { name: 'Search applications' })
    const counter = page.locator('[data-catalog-count]')
    await expect(counter).toHaveText('2 apps')
    await page.getByRole('button', { name: 'Installed', exact: true }).click()
    await search.fill('zzz')
    await expect(counter).toHaveText('No results for "zzz"')
    catalog.unavailable = true
    registryUnavailable = true
    await page.clock.setFixedTime(new Date('2026-10-14T20:43:10Z'))
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
    await expect(page.getByText(/Retry both unavailable lists above/)).toBeVisible({
      timeout: 15_000,
    })
    await expect(page.getByText('No matching applications')).toHaveCount(0)
    await expect(counter).toHaveCount(0)
    await captureHonestEmpty(page, 'stale-both-sources')
    await assertShellGeometry(page)
    await runAxe(page)
    catalog.unavailable = false
    await page.getByRole('button', { name: 'Retry', exact: true }).click()
    await expect(page.getByText(/Retry the unavailable list above/)).toBeVisible()
    await expect(counter).toHaveCount(0)
    registryUnavailable = false
    await page.getByRole('button', { name: 'Retry installed apps' }).click()
    await expect(counter).toHaveText('No results for "zzz"')
    await expect(page.getByText('No matching applications')).toBeVisible()
    await expect(search).toHaveValue('zzz')
    await expect(search).toBeFocused()
  })
}

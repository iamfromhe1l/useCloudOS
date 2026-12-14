import { readFile } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { parse } from 'yaml'

import { assertShellGeometry, preparePage } from './helpers'
import { registerStoreFriendlyDetailTests } from './store-friendly-details.cases'

const mode = process.env.USECLOUD_STORE_THEME === 'light' ? 'light' : 'dark'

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
  const details = containers.getByRole('button', { name: /Containers/i })
  await details.focus()
  await details.press('Enter')
  await expect(page.getByText('Requested access', { exact: true })).toBeVisible()
  const back = page.getByRole('button', { name: 'All applications' })
  await back.focus()
  await back.press('Enter')
  await expect(details).toBeFocused()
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

test('Store Open link uses the shared action recipe in forced colors', async ({ page }, info) => {
  await preparePage(page, mode)
  await mockCatalog(page)
  await page.goto('/store')
  const containers = page.locator('[data-catalog-app="containers"]')
  const open = containers.getByRole('link', { name: 'Open', exact: true })
  const install = page
    .locator('[data-catalog-app="files"]')
    .getByRole('button', { name: 'Install', exact: true })
  await expect(open).toHaveAttribute('href', '/apps/containers')
  await expect(install).toBeVisible()
  const read = (target: typeof open) =>
    target.evaluate((element) => {
      const css = getComputedStyle(element)
      const rect = element.getBoundingClientRect()
      return {
        color: css.color,
        background: css.backgroundColor,
        border: css.borderTopColor,
        radius: css.borderTopLeftRadius,
        width: rect.width,
        height: rect.height,
        outline: css.outlineStyle,
        outlineOffset: parseFloat(css.outlineOffset),
        visibleFocus: element.matches(':focus-visible'),
      }
    })
  const before = await read(open)
  expect(before.radius).toBe((await read(install)).radius)
  await page.screenshot({ path: info.outputPath('store-normal.png'), animations: 'disabled' })
  await page.emulateMedia({ forcedColors: 'active' })
  await containers.locator('[data-catalog-details]').focus()
  await page.keyboard.press('Tab')
  await expect(open).toBeFocused()
  await expect(open).toBeInViewport()
  const after = await read(open)
  const button = await read(install)
  expect(after.color).toBe(button.color)
  expect(after.background).toBe(button.background)
  expect(after.border).toBe(button.border)
  expect(after.radius).toBe(button.radius)
  expect(after.width).toBeCloseTo(before.width, 1)
  expect(after.height).toBeCloseTo(before.height, 1)
  expect(after.visibleFocus).toBe(true)
  expect(after.outline).toBe('solid')
  expect(after.outlineOffset).toBeGreaterThan(0)
  console.log(
    'Store Open link action',
    JSON.stringify({ project: info.project.name, before, after, button }),
  )
  await page.screenshot({ path: info.outputPath('store-forced-focus.png'), animations: 'disabled' })
})

test('Store keeps All usable while the installed registry fails and recovers', async ({ page }) => {
  await preparePage(page, mode)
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

test('Store keeps cached Installed cards and reports a background refresh error', async ({
  page,
}) => {
  await preparePage(page, mode)
  await mockCatalog(page)
  let unavailable = false
  await page.route('**/api/v1/apps', (route) =>
    unavailable
      ? route.fulfill({
          status: 503,
          json: { error: { code: 'UNAVAILABLE', message: 'Registry unavailable' } },
        })
      : route.fallback(),
  )

  await page.goto('/store')
  await page.getByRole('button', { name: 'Installed', exact: true }).click()
  const card = page.locator('[data-catalog-app="containers"]')
  await expect(card.getByRole('link', { name: 'Open' })).toBeVisible()

  unavailable = true
  await page.clock.setFixedTime(new Date('2026-10-14T20:43:10Z'))
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  const retry = page.getByRole('button', { name: 'Retry installed apps' })
  await expect(retry).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('alert')).toContainText(/last known/i)
  await expect(card).toBeVisible()
  if (process.env.USECLOUD_STORE_EVIDENCE === '1') {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({
      path: test.info().outputPath(`store-refresh-error-${mode}.png`),
      animations: 'disabled',
    })
  }
  await expect(page.getByText('No installed applications in the catalog')).toHaveCount(0)

  unavailable = false
  await retry.click()
  await expect(retry).toHaveCount(0)
  await expect(card.getByRole('link', { name: 'Open' })).toBeVisible()
})

registerStoreFriendlyDetailTests()

test('Store explains Immich without offering a package or claiming protection', async ({
  page,
}) => {
  await preparePage(page, mode)
  await mockCatalog(page)
  await page.goto('/store')
  const search = page.getByRole('textbox', { name: 'Search applications' })
  await search.fill('  IMMICH  ')
  const guide = page.getByRole('region', { name: 'Immich photo archive' })
  await expect(guide.getByText('On server · Unknown')).toBeVisible()
  await expect(guide.getByText('Backed up · Unknown')).toBeVisible()
  await expect(guide.locator('button')).toHaveCount(0)
  const review = guide.getByRole('link', { name: 'Review installed apps' })
  await expect(review).toHaveAttribute('href', '/settings?section=apps')
  await expect(page.locator('[data-catalog-app]')).toHaveCount(0)
  await expect(search).toBeFocused()
  await assertShellGeometry(page)
  if (process.env.USECLOUD_STORE_EVIDENCE === '1') {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({
      path: test.info().outputPath(`store-immich-${mode}.png`),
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
  const installed = page.getByRole('button', { name: 'Installed', exact: true })
  await installed.press('Enter')
  await expect(guide).toHaveCount(0)
  await expect(page.getByText('No matching applications')).toBeVisible()
  await page.getByRole('button', { name: 'All apps', exact: true }).press('Enter')
  await review.press('Enter')
  await expect(page).toHaveURL(/\/settings\?section=apps$/)
})

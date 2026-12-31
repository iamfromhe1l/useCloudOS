import { readFile } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { parse } from 'yaml'

import { assertShellGeometry, preparePage } from './helpers'
import { checkPlanCatalogRecovery, mockPlanCatalog } from './store-plan-catalog-recovery'

async function localOnly(page: Page, baseURL: string | undefined) {
  const unexpected: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== baseURL || request.method() !== 'GET')
      unexpected.push(request.method() + ' ' + request.url())
  })
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (
      url.origin === baseURL &&
      !url.pathname.startsWith('/api/') &&
      route.request().method() === 'GET'
    )
      return route.continue()
    unexpected.push('unhandled ' + route.request().method() + ' ' + url.pathname)
    return route.abort()
  })
  return unexpected
}

async function check(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .include('[data-app-window]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(violations.filter(({ impact }) => impact === 'critical' || impact === 'serious')).toEqual(
    [],
  )
  await assertShellGeometry(page)
}

for (const theme of ['light', 'dark'] as const) {
  test(
    'Store setup profiles preserve search and filter in ' + theme,
    async ({ page, baseURL }, info) => {
      test.skip(!['compact', 'desktop'].includes(info.project.name))
      const unexpected = await localOnly(page, baseURL)
      await preparePage(page, theme)
      const candidates = await Promise.all(
        ['containers', 'files'].map(async (id) => ({
          manifest: parse(
            await readFile(
              new URL('../../../apps/' + id + '/manifest/manifest.yaml', import.meta.url),
              'utf8',
            ),
          ),
          digest: (id === 'containers' ? 'b' : 'a').repeat(64),
          sizeBytes: 4096,
          trust: 'unsigned',
        })),
      )
      const setCatalogMode = await mockPlanCatalog(page, candidates)
      await page.goto('/store')
      const search = page.getByRole('textbox', { name: 'Search applications' })
      const counter = page.locator('[data-catalog-count]')
      const profiles = page.getByRole('button', { name: 'Setup profiles', exact: true })
      const capture = async (name: string) => {
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' })
        expect(unexpected).toEqual([])
      }
      await expect(counter).toHaveText('2 apps')
      await search.fill('containers')
      await page.getByRole('button', { name: 'Installed', exact: true }).click()
      await expect(counter).toHaveText('1 result for "containers"')
      await expect(page.getByRole('button', { name: 'Installed', exact: true })).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(page.getByRole('button', { name: 'Recipes', exact: true })).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(profiles).toBeFocused()
      await page.keyboard.press('Enter')
      const back = page.getByRole('button', { name: 'All applications', exact: true })
      await expect(back).toBeFocused()
      const preview = page.getByRole('region', { name: 'Setup plan' })
      const family = preview.getByRole('radio', { name: 'Family' })
      const home = preview.getByRole('radio', { name: 'Home Server' })
      await expect(preview.getByText('Choose a setup profile')).toBeVisible()
      await expect(preview.getByText('Changing profiles clears your choices.')).toBeVisible()
      await expect(family).not.toBeChecked()
      await expect(home).not.toBeChecked()
      await expect(counter).toHaveCount(0)
      await check(page)
      await capture('chooser')
      await page.keyboard.press('Tab')
      await expect(family).toBeFocused()
      await page.keyboard.press('Space')
      await expect(family).toBeChecked()
      await expect(preview.getByText(/Start with Files for household documents/)).toBeVisible()
      const files = preview.getByRole('switch', { name: 'Include Files' })
      const backup = preview.getByRole('switch', { name: 'Include Backup' })
      const containers = preview.getByRole('switch', { name: 'Include Containers' })
      for (const item of [files, backup, containers]) await expect(item).not.toBeChecked()
      await page.keyboard.press('Tab')
      await expect(files).toBeFocused()
      await page.keyboard.press('Space')
      await expect(files).toBeChecked()
      await page.keyboard.press('Tab')
      await expect(backup).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(containers).toBeFocused()
      await page.keyboard.press('Space')
      await expect(containers).toBeChecked()
      await expect(preview.getByRole('status')).toHaveText('2 of 3 suggested applications selected')
      await check(page)
      await files.scrollIntoViewIfNeeded()
      await capture('family-choices')
      await page.keyboard.press('Tab')
      const review = preview.getByRole('button', { name: 'Review plan' })
      await expect(review).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(preview.getByRole('heading', { name: 'Review your setup plan' })).toBeFocused()
      await expect(preview.getByRole('status')).toHaveText('1 of 2 installed · 1 not installed')
      await expect(preview.getByRole('group', { name: 'Backup', exact: true })).toHaveCount(0)
      await expect(
        preview.getByRole('group', { name: 'Files', exact: true }).getByText('Not installed'),
      ).toBeVisible()
      await expect(
        preview
          .getByRole('group', { name: 'Containers', exact: true })
          .getByText('Installed', { exact: true }),
      ).toBeVisible()
      await check(page)
      await capture('plan-overview')
      const reviewFiles = preview.getByRole('button', { name: 'Review Files in Store' })
      const reviewContainers = preview.getByRole('button', { name: 'Review Containers in Store' })
      for (const name of [
        'Edit choices',
        'Refresh installed apps',
        'Refresh catalog',
        'Review Files in Store',
      ]) {
        await page.keyboard.press('Tab')
        await expect(preview.getByRole('button', { name })).toBeFocused()
      }
      await capture('plan-files')
      await page.keyboard.press('Enter')
      const returnToPlan = page.getByRole('button', { name: 'Back to setup plan' })
      await expect(returnToPlan).toBeFocused()
      await expect(
        page.getByRole('heading', { name: 'Requested access', exact: true }),
      ).toBeVisible()
      await capture('package-detail')
      await page.keyboard.press('Enter')
      await expect(reviewFiles).toBeFocused()
      await expect(preview.getByRole('status')).toHaveText('1 of 2 installed · 1 not installed')
      await page.keyboard.press('Tab')
      await expect(reviewContainers).toBeFocused()
      await capture('plan-containers')
      if (theme === 'light' && info.project.name === 'compact')
        await checkPlanCatalogRecovery(page, preview, setCatalogMode, capture)
      await back.click()
      await expect(profiles).toBeFocused()
      await expect(search).toHaveValue('containers')
      await expect(page.getByRole('button', { name: 'Installed', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await expect(counter).toHaveText('1 result for "containers"')
      await check(page)
      await page.keyboard.press('Enter')
      await expect(preview.getByRole('heading', { name: 'Review your setup plan' })).toBeVisible()
      await preview.getByRole('button', { name: 'Edit choices' }).click()
      await home.click()
      await expect(
        preview.getByText(/Consider Containers if you manage existing containers/),
      ).toBeVisible()
      await expect(preview.getByRole('status')).toHaveText('0 of 3 suggested applications selected')
      await review.click()
      await expect(preview.getByText('No apps selected')).toBeVisible()
      await check(page)
      await capture('empty-plan')
      expect(unexpected).toEqual([])
    },
  )

  test(
    'Store setup profiles remain local with an empty or unavailable catalog in ' + theme,
    async ({ page, baseURL }, info) => {
      test.skip(!['compact', 'desktop'].includes(info.project.name))
      const unexpected = await localOnly(page, baseURL)
      await preparePage(page, theme)
      let unavailable = false
      let registryUnavailable = false
      await page.route('**/api/v1/apps', (route) =>
        registryUnavailable
          ? route.fulfill({
              status: 503,
              json: { error: { message: 'Synthetic registry unavailable' } },
            })
          : route.fallback(),
      )
      await page.route('**/api/v1/catalog', (route) =>
        unavailable
          ? route.fulfill({
              status: 503,
              json: { error: { message: 'Synthetic catalog unavailable' } },
            })
          : route.fulfill({ json: { applications: [], source: 'local' } }),
      )
      await page.goto('/store')
      const profiles = page.getByRole('button', { name: 'Setup profiles', exact: true })
      await expect(page.getByText('Local catalog is empty')).toBeVisible()
      await profiles.click()
      await page.getByRole('radio', { name: 'Family' }).click()
      await page.getByRole('switch', { name: 'Include Backup' }).click()
      await page.getByRole('button', { name: 'Review plan' }).click()
      const backup = page.getByRole('group', { name: 'Backup', exact: true })
      await expect(backup.getByText('Not offered in the current catalog.')).toBeVisible()
      await expect(backup.getByText('Not installed')).toBeVisible()
      await page.getByRole('button', { name: 'All applications', exact: true }).click()
      await expect(profiles).toBeFocused()
      await expect(page.getByText('Local catalog is empty')).toBeVisible()
      unavailable = true
      registryUnavailable = true
      await page.clock.setFixedTime(new Date('2026-10-14T20:43:10Z'))
      await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
      await expect(page.getByText('Could not refresh the catalog')).toBeVisible()
      await profiles.click()
      await page.getByRole('button', { name: 'Refresh installed apps' }).click()
      await expect(backup.getByText('Installed status unknown')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Refresh installed apps' })).toBeEnabled()
      await expect(backup.getByText('Catalog availability unknown.')).toBeVisible()
      await expect(backup.getByRole('button')).toHaveCount(0)
      await check(page)
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({
        path: info.outputPath('unknown-catalog.png'),
        animations: 'disabled',
      })
      registryUnavailable = false
      await page.getByRole('button', { name: 'Refresh installed apps' }).click()
      await expect(backup.getByText('Not installed')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Refresh installed apps' })).toBeFocused()
      await page.getByRole('button', { name: 'All applications' }).click()
      await expect(page.getByText('No apps in last known results')).toBeVisible()
      expect(unexpected).toEqual([])
    },
  )
}

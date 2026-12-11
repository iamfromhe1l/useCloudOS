import { readFile } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { parse } from 'yaml'

import { assertShellGeometry, preparePage } from './helpers'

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
          digest: 'fixture-' + id,
          trust: 'unsigned',
        })),
      )
      await page.route('**/api/v1/catalog', (route) =>
        route.fulfill({ json: { applications: candidates, source: 'local' } }),
      )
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
      const preview = page.getByRole('region', { name: 'Setup profile preview' })
      const family = preview.getByRole('radio', { name: 'Family' })
      const home = preview.getByRole('radio', { name: 'Home Server' })
      await expect(preview.getByText('Choose a setup profile')).toBeVisible()
      await expect(family).not.toBeChecked()
      await expect(home).not.toBeChecked()
      await expect(
        preview.getByText(/Package availability and installed status are unknown/),
      ).toBeVisible()
      await expect(counter).toHaveCount(0)
      await check(page)
      await capture('chooser')
      await page.keyboard.press('Tab')
      await expect(family).toBeFocused()
      await page.keyboard.press('Space')
      await expect(family).toBeChecked()
      await expect(preview.getByText(/Start with Files for household documents/)).toBeVisible()
      await expect(preview.getByRole('group', { name: 'Files', exact: true })).toBeVisible()
      await expect(preview.getByRole('group', { name: 'Backup', exact: true })).toBeVisible()
      await expect(preview.getByRole('group', { name: 'Containers', exact: true })).toBeVisible()
      await expect(preview.getByRole('status')).toHaveText('Family · 3 suggested applications')
      await expect(preview.getByRole('switch')).toHaveCount(0)
      await expect(preview.getByText('Available', { exact: true })).toHaveCount(0)
      await expect(preview.getByText('Unavailable', { exact: true })).toHaveCount(0)
      await expect(preview.getByText('Unknown', { exact: true })).toHaveCount(0)
      await expect(preview.getByRole('button')).toHaveCount(0)
      await expect(preview.getByRole('link')).toHaveCount(0)
      await check(page)
      await capture('family-top')
      const familyLast = preview.getByRole('group', { name: 'Containers', exact: true })
      await familyLast.evaluate((element) => element.scrollIntoView({ block: 'center' }))
      await expect(familyLast).toBeInViewport({ ratio: 1 })
      await capture('family-bottom')
      await expect(family).toBeFocused()
      await page.keyboard.press('ArrowRight')
      await expect(home).toBeFocused()
      await page.keyboard.press('Space')
      await expect(home).toBeChecked()
      await expect(preview.getByRole('status')).toHaveText('Home Server · 3 suggested applications')
      await expect(
        preview.getByText(/Consider Containers if you manage existing containers/),
      ).toBeVisible()
      await expect(preview.getByRole('group')).toHaveCount(3)
      expect(
        await preview
          .getByRole('group')
          .evaluateAll((cards) => cards.map((card) => card.getAttribute('aria-label'))),
      ).toEqual(['Containers', 'Files', 'Backup'])
      await check(page)
      await back.scrollIntoViewIfNeeded()
      await capture('home-server-top')
      const homeLast = preview.getByRole('group', { name: 'Backup', exact: true })
      await homeLast.evaluate((element) => element.scrollIntoView({ block: 'center' }))
      await expect(homeLast).toBeInViewport({ ratio: 1 })
      await capture('home-server-bottom')
      await expect(home).toBeFocused()
      await page.keyboard.press('Shift+Tab')
      await expect(back).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(profiles).toBeFocused()
      await expect(search).toHaveValue('containers')
      await expect(page.getByRole('button', { name: 'Installed', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await expect(counter).toHaveText('1 result for "containers"')
      await check(page)
      await capture('returned')
      await page.keyboard.press('Enter')
      await expect(preview.getByText('Choose a setup profile')).toBeVisible()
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
      await expect(page.getByRole('group', { name: 'Files', exact: true })).toBeVisible()
      await expect(
        page.getByText(/Package availability and installed status are unknown/),
      ).toBeVisible()
      await page.getByRole('button', { name: 'All applications', exact: true }).click()
      await expect(profiles).toBeFocused()
      await expect(page.getByText('Local catalog is empty')).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({
        path: info.outputPath('empty-catalog-return.png'),
        animations: 'disabled',
      })
      unavailable = true
      await page.clock.setFixedTime(new Date('2026-10-14T20:43:10Z'))
      await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
      await expect(page.getByText('Could not refresh the catalog')).toBeVisible()
      await profiles.click()
      await page.getByRole('radio', { name: 'Home Server' }).click()
      await expect(
        page.getByText(/Package availability and installed status are unknown/),
      ).toBeVisible()
      await expect(page.getByRole('group', { name: 'Containers', exact: true })).toBeVisible()
      await expect(
        page.getByRole('region', { name: 'Setup profile preview' }).getByRole('button'),
      ).toHaveCount(0)
      await check(page)
      await page.getByRole('button', { name: 'All applications' }).click()
      await expect(page.getByText('No apps in last known results')).toBeVisible()
      expect(unexpected).toEqual([])
    },
  )
}

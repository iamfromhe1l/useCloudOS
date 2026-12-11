import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { parse } from 'yaml'

import { assertShellGeometry, preparePage } from './helpers'

async function localOnly(page: Page, baseURL: string | undefined) {
  const unexpected: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== baseURL || request.method() !== 'GET')
      unexpected.push(request.method())
  })
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.origin === baseURL && !url.pathname.startsWith('/api/')) return route.continue()
    unexpected.push('unhandled request')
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
async function capture(page: Page, name: string, theme: string, project: string) {
  if (!process.env.USECLOUD_STORE_RECIPES_EVIDENCE) return
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({
    path: resolve(
      process.env.USECLOUD_STORE_RECIPES_EVIDENCE,
      name + '-' + project + '-' + theme + '.png',
    ),
    animations: 'disabled',
  })
}

for (const theme of ['light', 'dark']) {
  test('Store local recipes navigation in ' + theme, async ({ page, baseURL }, info) => {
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
        digest: 'test-' + id,
        trust: 'unsigned',
      })),
    )
    await page.route('**/api/v1/catalog', (route) =>
      route.fulfill({ json: { applications: candidates, source: 'local' } }),
    )
    await page.goto('/store')
    const search = page.getByRole('textbox', { name: 'Search applications' })
    const recipes = page.getByRole('button', { name: 'Recipes', exact: true })
    await search.fill('containers')
    await page.getByRole('button', { name: 'Installed' }).click()
    await expect(page.locator('[data-catalog-count]')).toHaveText('1 result for "containers"')
    await recipes.focus()
    await recipes.press('Enter')
    const back = page.getByRole('button', { name: 'All applications' })
    await expect(back).toBeFocused()
    await expect(page.getByText('No recipe selected')).toBeVisible()
    await expect(page.locator('[data-catalog-count]')).toHaveCount(0)
    await check(page)
    await capture(page, 'chooser', theme, info.project.name)
    const select = page.getByRole('button', { name: 'Shared files and recovery' })
    await select.focus()
    await select.press('Enter')
    const files = page.getByRole('group', { name: 'Files', exact: true })
    const backup = page.getByRole('group', { name: 'Backup', exact: true })
    await expect(files.getByText('files · 0.4.0')).toBeVisible()
    await expect(backup.getByText('backup · 0.15.0')).toBeVisible()
    await expect(
      page.getByText(/Package availability and installed status are unknown/),
    ).toBeVisible()
    await expect(page.getByRole('button', { name: /install|apply|update/i })).toHaveCount(0)
    await check(page)
    await capture(page, 'ready-top', theme, info.project.name)
    await backup.scrollIntoViewIfNeeded()
    await capture(page, 'ready-bottom', theme, info.project.name)
    await back.click()
    await expect(recipes).toBeFocused()
    await expect(search).toHaveValue('containers')
    await expect(page.getByRole('button', { name: 'Installed' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(page.locator('[data-catalog-count]')).toHaveText('1 result for "containers"')
    await check(page)
    await capture(page, 'returned', theme, info.project.name)
    await recipes.click()
    await expect(page.getByText('No recipe selected')).toBeVisible()
    expect(unexpected).toEqual([])
  })
  test(
    'local recipes remain reachable when application catalog is unavailable in ' + theme,
    async ({ page, baseURL }, info) => {
      test.skip(!['compact', 'desktop'].includes(info.project.name))
      const unexpected = await localOnly(page, baseURL)
      await preparePage(page, theme)
      await page.route('**/api/v1/catalog', (route) =>
        route.fulfill({ status: 503, json: { error: { message: 'Synthetic unavailable' } } }),
      )
      await page.goto('/store')
      await expect(
        page.getByText('Catalog unavailable. Installed applications remain usable.'),
      ).toBeVisible()
      await page.getByRole('button', { name: 'Recipes', exact: true }).click()
      await page.getByRole('button', { name: 'Shared files and recovery' }).click()
      await expect(page.getByRole('group', { name: 'Backup', exact: true })).toBeVisible()
      await check(page)
      await page.getByRole('button', { name: 'All applications' }).click()
      await expect(
        page.getByText('Catalog unavailable. Installed applications remain usable.'),
      ).toBeVisible()
      await expect(page.getByRole('button', { name: 'Recipes', exact: true })).toBeFocused()
      await check(page)
      await capture(page, 'catalog-unavailable', theme, info.project.name)
      expect(unexpected).toEqual([])
    },
  )
}

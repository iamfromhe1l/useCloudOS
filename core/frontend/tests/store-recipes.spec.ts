import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { parse } from 'yaml'

import { assertShellGeometry, preparePage } from './helpers'
import { registerJellyfin } from './store-jellyfin.cases'
import { registerMemos } from './store-memos.cases'
import { registerPaperless } from './store-paperless.cases'
import { recipeFixture } from './store-recipe-fixture'
import { registerRecipeSourceTests } from './store-recipe-source.cases'
import { registerReleaseTests } from './store-release.cases'
import { registerPollTests } from './store-release-poll.cases'
import { registerSupply } from './store-supply.cases'
import { registerSyncthing } from './store-syncthing.cases'
import { checkUpstream } from './store-upstream.cases'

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
    await expect(files.getByText('files · 0.7.0')).toBeVisible()
    await expect(backup.getByText('backup · 0.16.0')).toBeVisible()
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

for (const theme of ['light', 'dark']) {
  test(
    'Recipe review separates installed versions from catalog matches in ' + theme,
    async ({ page, baseURL }, info) => {
      test.skip(!['compact', 'desktop'].includes(info.project.name))
      const unexpected = await localOnly(page, baseURL)
      await preparePage(page, theme)
      const state = await recipeFixture(page)
      await page.goto('/store')
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      await button('Recipes').press('Enter')
      await button('Shared files and recovery').press('Enter')
      const start = button('Review on this server')
      await start.press('Enter')
      const review = page.getByRole('region', { name: 'Recipe review' })
      const card = button('Review Files in Store')
      await expect(button('Back to declarations')).toBeFocused()
      await expect(review).toContainText('Installed version 0.6.0 · differs')
      await expect(review).toContainText('Not offered in this catalog')
      await expect(review).toContainText('Not installed')
      await expect(button('Review Backup in Store')).toHaveCount(0)
      await check(page)
      await capture(page, 'comparison', theme, info.project.name)
      await card.press('Enter')
      const back = button('Back to recipe review')
      await expect(back).toBeFocused()
      await expect(page.getByText('Store catalog', { exact: true })).toBeVisible()
      await expect(page.locator('[data-catalog-app="files"]').locator('button, a')).toHaveCount(0)
      await expect(page.locator('[data-catalog-app="files"]')).toBeVisible()
      await check(page)
      await capture(page, 'card', theme, info.project.name)
      await back.press('Enter')
      await expect(card).toBeFocused()
      state.catalogDown = true
      await button('Refresh catalog').press('Enter')
      await expect(review).toContainText('Unavailable · previous reading withheld')
      await expect(review).toContainText('Installed version 0.6.0 · differs')
      await expect(card).toHaveCount(0)
      await check(page)
      await capture(page, 'catalog-stale', theme, info.project.name)
      state.catalogDown = false
      state.both = true
      await button('Refresh catalog').press('Enter')
      await expect(button('Review Backup in Store')).toBeVisible()
      state.registryDown = true
      await button('Refresh installed apps').press('Enter')
      await expect(review).toContainText('Unavailable · previous reading withheld')
      await expect(review).not.toContainText('0.6.0')
      await expect(review).toContainText('2 of 2 versions match')
      await check(page)
      await capture(page, 'registry-stale', theme, info.project.name)
      state.registryDown = false
      await button('Refresh installed apps').press('Enter')
      await expect(review).toContainText('Installed version 0.6.0 · differs')
      await button('Back to declarations').press('Enter')
      await expect(start).toBeFocused()
      await expect(button('Shared files and recovery')).toHaveAttribute('aria-pressed', 'true')
      await button('All applications').press('Enter')
      await expect(button('Recipes')).toBeFocused()
      expect(unexpected).toEqual([])
    },
  )
}

registerRecipeSourceTests()
test('Recipe version comparisons remain readable by keyboard at 200% text size', async ({
  page,
  baseURL,
}, info) => {
  test.skip(!['compact', 'desktop'].includes(info.project.name))
  const unexpected = await localOnly(page, baseURL)
  await preparePage(page, 'dark')
  await recipeFixture(page)
  await page.goto('/store')
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Recipes').press('Enter')
  await button('Shared files and recovery').press('Enter')
  await page.keyboard.press('Tab')
  await expect(button('Review on this server')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(button('Back to declarations')).toBeFocused()
  const review = page.getByRole('region', { name: 'Recipe review' })
  await expect(review).toContainText('Installed version 0.6.0 · differs')
  for (const name of ['Refresh catalog', 'Refresh installed apps', 'Review Files in Store']) {
    await page.keyboard.press('Tab')
    await expect(button(name)).toBeFocused()
    await expect(button(name)).toBeInViewport()
  }
  expect(await review.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  await capture(page, 'zoom', 'dark', info.project.name)
  expect(unexpected).toEqual([])
})
for (const theme of ['light', 'dark']) {
  test('Upstream requirements stay local in ' + theme, async ({ page, baseURL }, info) => {
    test.skip(!['compact', 'desktop'].includes(info.project.name))
    const unexpected = await localOnly(page, baseURL)
    await preparePage(page, theme)
    await recipeFixture(page)
    await page.goto('/store')
    await page.getByRole('button', { name: 'Recipes', exact: true }).press('Enter')
    await checkUpstream(page, theme, info.project.name, check, capture)
    expect(unexpected).toEqual([])
  })
}
for (const register of [registerReleaseTests, registerPollTests, registerSupply]) register()
for (const run of [registerJellyfin, registerSyncthing, registerPaperless, registerMemos]) run()

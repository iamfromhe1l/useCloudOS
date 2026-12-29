import { readFile } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { chromium, expect, type Page, test } from '@playwright/test'
import { parse } from 'yaml'

import { assertShellGeometry, preparePage } from './helpers'
import { updateReflow } from './store-dialog-reflow'

async function openStore(page: Page, theme: 'dark' | 'light', long = false) {
  await preparePage(page, theme)
  const applications = await Promise.all(
    ['containers', 'files', 'backup'].map(async (id) => ({
      manifest: parse(
        await readFile(
          new URL('../../../apps/' + id + '/manifest/manifest.yaml', import.meta.url),
          'utf8',
        ),
      ),
      digest: 'synthetic-' + id,
      trust: 'unsigned',
    })),
  )
  if (long) applications[1].manifest.metadata.name = 'Home library ' + 'Archive'.repeat(10)
  await page.route('**/api/v1/catalog', (r) =>
    r.fulfill({ json: { applications, source: 'local' } }),
  )
  const writes: string[] = []
  page.on('request', (request) => {
    if (request.method() !== 'GET') writes.push(request.method())
  })
  await page.goto('/store')
  return writes
}
for (const theme of ['dark', 'light'] as const)
  test('Store composition ' + theme, async ({ page }, info) => {
    const writes = await openStore(page, theme)
    const capture = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({
        path: info.outputPath(theme + '-' + name + '.png'),
        animations: 'disabled',
      })
    }

    const files = page.locator('[data-catalog-app="files"]')
    await expect(files).toBeVisible()
    await capture('catalog')
    await expect(page.getByRole('heading', { name: 'Containers', exact: true })).toHaveCount(1)
    await expect(page.locator('[data-featured-app]')).toHaveCount(1)
    await expect(files.getByRole('heading')).toBeInViewport({ ratio: 1 })
    await files.locator('[data-catalog-details]').press('Enter')
    await expect(page.getByText('Requested access', { exact: true })).toBeVisible()
    const labels = await page.locator('[data-catalog-app]').innerText()
    expect(labels.indexOf('Files')).toBeGreaterThanOrEqual(0)
    expect(labels.indexOf('synthetic-files')).toBeGreaterThan(labels.indexOf('Files'))
    expect(labels.indexOf('Requested access')).toBeGreaterThan(labels.indexOf('synthetic-files'))
    await capture('details')
    await page.getByRole('button', { name: 'Install', exact: true }).press('Enter')
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toBeInViewport({
      ratio: 1,
    })
    await capture('install')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Install', exact: true })).toBeFocused()
    expect(writes).toEqual([])
    await assertShellGeometry(page)
    expect(
      (await new AxeBuilder({ page }).include('[data-app-window]').analyze()).violations.filter(
        (v) => ['critical', 'serious'].includes(v.impact ?? ''),
      ),
    ).toEqual([])
  })

for (const theme of ['dark', 'light'] as const)
  test('Long names and focus at 200% root text ' + theme, async ({ page }, info) => {
    await openStore(page, theme, true)
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
    const files = page.locator('[data-catalog-app="files"]')
    const open = files.locator('[data-catalog-details]')
    await open.focus()
    await expect(open).toBeInViewport()
    expect(await open.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true)
    await page.screenshot({ path: info.outputPath(theme + '-forced-root200.png') })
    await open.press('Enter')
    await page.getByRole('button', { name: 'All applications' }).press('Enter')
    await expect(open).toBeFocused()
    await assertShellGeometry(page)
  })

const zoom = test.extend({
  page: async ({ viewport, baseURL }, runPage) => {
    const ctx = await chromium.launchPersistentContext('', {
      executablePath: process.env.USECLOUD_CHROMIUM,
      channel: 'chromium',
      headless: true,
      viewport,
      baseURL,
      locale: 'en-US',
      timezoneId: 'UTC',
      reducedMotion: 'reduce',
      colorScheme: 'dark',
    })
    try {
      const page = ctx.pages()[0]
      await page.goto('chrome://settings/appearance')
      await page
        .locator('select')
        .filter({ has: page.locator('option', { hasText: '200%' }) })
        .first()
        .selectOption({ label: '200%' })
      await runPage(page)
    } finally {
      await ctx.close()
    }
  },
})

for (const theme of ['dark', 'light'] as const)
  zoom('Browser zoom ' + theme, async ({ page, viewport }, info) => {
    const writes = await openStore(page, theme, true)
    expect(await page.evaluate(() => innerWidth)).toBe(viewport!.width / 2)
    const files = page.locator('[data-catalog-app="files"]')
    const trigger = files.locator('[data-catalog-details]')
    const shot = async (name: string) => {
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: info.outputPath(theme + '-' + name + '-zoom.png') })
    }
    await trigger.focus()
    await expect(trigger).toBeInViewport()
    await shot('catalog')
    await trigger.press('Enter')
    const install = page.getByRole('button', { name: 'Install', exact: true })
    await install.focus()
    await expect(install).toBeInViewport()
    await install.press('Enter')
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await shot('install')
    const cancel = dialog.getByRole('button', { name: 'Cancel' })
    await expect(cancel).toBeInViewport({ ratio: 1 })
    await cancel.focus()
    await expect(cancel).toBeInViewport()
    await shot('cancel')
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    await cancel.press('Enter')
    await expect(install).toBeFocused()
    expect(writes).toEqual([])
  })

for (const theme of ['dark', 'light'] as const)
  test('Store states ' + theme, async ({ page }, info) => {
    await preparePage(page, theme)
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let available = false
    await page.route('**/api/v1/catalog', async (r) => {
      await gate
      return available
        ? r.fulfill({ json: { applications: [], source: 'local' } })
        : r.fulfill({ status: 503, json: {} })
    })
    const capture = async (state: string) =>
      page.screenshot({
        path: info.outputPath(info.project.name + '-' + theme + '-' + state + '.png'),
        animations: 'disabled',
      })
    await page.goto('/store')
    await expect(page.getByRole('status', { name: 'Loading catalog' })).toBeVisible()
    await capture('loading')
    release()
    const retry = page.getByRole('button', { name: 'Retry', exact: true })
    await expect(retry).toBeVisible()
    await expect(page.getByText('Local catalog is empty')).toHaveCount(0)
    await capture('unavailable')
    available = true
    await retry.press('Enter')
    await expect(page.getByText('Local catalog is empty')).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Search applications' })).toBeFocused()
    await capture('empty')
  })

for (const theme of ['dark', 'light'] as const) {
  zoom('Update footer browser zoom ' + theme, async ({ page, viewport }, info) => {
    await updateReflow(page, info, theme, false)
    expect(await page.evaluate(() => innerWidth)).toBe(viewport!.width / 2)
  })
  test('Update footer forced root ' + theme, async ({ page }, info) =>
    updateReflow(page, info, theme, true),
  )
}

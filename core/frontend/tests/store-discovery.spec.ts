import { readFile } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { parse } from 'yaml'

import { assertShellGeometry, preparePage } from './helpers'

test('Store filters catalog entries without losing the search on Back', async ({ page }) => {
  const mode = process.env.USECLOUD_STORE_THEME === 'light' ? 'light' : 'dark'
  await preparePage(page, mode)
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

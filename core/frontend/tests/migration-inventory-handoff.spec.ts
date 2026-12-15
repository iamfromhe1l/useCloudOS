import { readFile } from 'node:fs/promises'

import { expect, test } from '@playwright/test'
import { parse } from 'yaml'

import { preparePage } from './helpers'

test('Store cannot infer completeness from identical capped inventory exports', async ({
  page,
  baseURL,
}, info) => {
  test.skip(info.project.name !== 'desktop')
  const unexpected: string[] = []
  await preparePage(page, 'dark')
  const manifest = parse(
    await readFile(new URL('../../../apps/files/manifest/manifest.yaml', import.meta.url), 'utf8'),
  )
  const applications = Array.from({ length: 257 }, (_, index) => ({
    manifest: {
      ...manifest,
      navigation: { ...manifest.navigation, desktop: false, dock: false },
      metadata: { ...manifest.metadata, id: 'fixture-' + index, name: 'Fixture ' + index },
    },
    status: 'running',
    trust: 'verified',
    grants: [],
    digest: 'synthetic',
  }))
  let count = 256
  await page.route('**/api/v1/apps', (route) =>
    route.fulfill({
      json: {
        applications: applications.slice(0, count),
        systemApplications: [
          {
            id: 'settings',
            name: 'Settings',
            route: '/settings',
            icon: 'settings',
            colorRole: 'primary',
            desktop: true,
            dock: true,
          },
          {
            id: 'store',
            name: 'Store',
            route: '/store',
            icon: 'apps',
            colorRole: 'primary',
            desktop: true,
            dock: true,
          },
        ],
      },
    }),
  )
  await page.route('**/api/v1/catalog', (route) =>
    route.fulfill({ json: { source: 'local', applications: [] } }),
  )
  await page.route('**/*', (route) => {
    const request = route.request()
    if (new URL(request.url()).origin !== baseURL || request.method() !== 'GET') {
      unexpected.push(request.method())
      return route.abort()
    }
    return route.fallback()
  })
  async function exportInventory() {
    await page.goto('/settings?section=apps')
    await page.getByRole('link', { name: 'Prepare migration checklist' }).click()
    const download = page.getByRole('button', { name: 'Download application inventory' })
    await expect(download).not.toHaveAttribute('aria-disabled', 'true')
    await expect(page.getByText(/On the new server, open Store options/)).toBeVisible()
    await expect(page.getByText(/This export is partial/)).toHaveCount(count > 256 ? 1 : 0)
    if (count > 256) {
      await expect(page.getByText(/Omitted at the limit: 1/)).toBeInViewport()
      await page.screenshot({
        path: info.outputPath('settings-partial.png'),
        animations: 'disabled',
      })
    }
    const pending = page.waitForEvent('download')
    await download.click()
    return readFile(await (await pending).path())
  }
  const complete = await exportInventory()
  count = 257
  const partial = await exportInventory()
  expect(partial).toEqual(complete)
  expect(JSON.parse(partial.toString()).applications).toHaveLength(256)

  count = 0
  await page.goto('/store')
  await page.getByRole('button', { name: 'Store options' }).click()
  await page.getByRole('menuitem', { name: 'Review application inventory' }).click()
  const review = page.getByRole('region', { name: 'Migration inventory review' })
  const pending = page.waitForEvent('filechooser')
  await review.getByRole('button', { name: 'Choose inventory file' }).click()
  await (
    await pending
  ).setFiles({ name: 'complete.json', mimeType: 'application/json', buffer: partial })
  await expect(review.getByRole('status')).toContainText('256 applications listed')
  await expect(review.getByRole('status')).toContainText('0 installed · 256 not installed')
  await expect(review.getByText(/It could list every application or omit some/)).toBeVisible()
  await expect(review.getByText(/does not confirm compatibility/)).toBeVisible()
  await expect(review.getByText(/nothing is installed, removed or restored/)).toBeVisible()
  await page.screenshot({ path: info.outputPath('store-limit.png'), animations: 'disabled' })
  expect(unexpected).toEqual([])
})

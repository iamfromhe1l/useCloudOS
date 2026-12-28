import { readFile } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { parse } from 'yaml'

import { assertShellGeometry, preparePage } from './helpers'

for (const theme of ['light', 'dark'] as const) {
  test(
    'Review local migration inventory and return from Store in ' + theme,
    async ({ page, baseURL }, info) => {
      test.skip(!['compact', 'desktop'].includes(info.project.name))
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
      let registryUnavailable = false
      let catalogUnavailable = false
      let duplicate = false
      await page.route('**/api/v1/apps', (route) =>
        registryUnavailable
          ? route.fulfill({
              status: 403,
              json: { error: { message: 'Synthetic registry unavailable' } },
            })
          : route.fallback(),
      )
      await page.route('**/api/v1/catalog', (route) =>
        catalogUnavailable
          ? route.fulfill({
              status: 503,
              json: { error: { message: 'Synthetic catalog unavailable' } },
            })
          : route.fulfill({
              json: {
                applications: duplicate ? [...candidates, candidates[1]] : candidates,
                source: 'local',
              },
            }),
      )
      await page.goto('/store')
      const counter = page.locator('[data-catalog-count]')
      await expect(counter).toHaveText('2 apps')
      const search = page.getByRole('textbox', { name: 'Search applications' })
      await search.fill('containers')
      await page.getByRole('button', { name: 'Installed', exact: true }).click()
      const menu = page.getByRole('button', { name: 'Store options' })
      const open = async () => {
        // Use the real menu's keyboard navigation, not a direct route.
        await menu.focus()
        await page.keyboard.press('Enter')
        await expect(
          page.getByRole('menuitem', { name: 'Install from .usecloud file' }),
        ).toBeFocused()
        await page.keyboard.press('ArrowDown')
        await expect(
          page.getByRole('menuitem', { name: 'Review application inventory' }),
        ).toBeFocused()
        await page.keyboard.press('Enter')
        await expect(page.getByRole('button', { name: 'All applications' })).toBeFocused()
      }
      const region = page.getByRole('region', { name: 'Migration inventory review' })
      const choose = region.getByRole('button', { name: 'Choose inventory file' })
      const capture = async (name: string) => {
        await page.evaluate(() => document.fonts.ready)
        const { violations } = await new AxeBuilder({ page })
          .include('[data-app-window]')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
        expect(
          violations.filter(({ impact }) => impact === 'critical' || impact === 'serious'),
        ).toEqual([])
        await assertShellGeometry(page)
        await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' })
        expect(unexpected).toEqual([])
      }
      const select = async (content: string) => {
        await expect(choose).toBeFocused()
        await page.bringToFront()
        const [chooser] = await Promise.all([
          page.waitForEvent('filechooser', { timeout: 10_000 }),
          choose.press('Enter'),
        ])
        await chooser.setFiles({
          name: 'fictional-inventory.json',
          mimeType: 'application/json',
          buffer: Buffer.from(content),
        })
      }
      await open()
      await expect(region.getByText('Choose an inventory to compare')).toBeVisible()
      await capture('empty')
      await page.keyboard.press('Tab')
      await select('{')
      await expect(region.getByRole('alert')).toContainText('Could not read JSON')
      await expect(choose).toBeFocused()
      await capture('invalid')
      const inventory = {
        applications: [
          {
            id: 'containers',
            name: 'Containers',
            version: candidates[0]!.manifest.metadata.version,
          },
          { id: 'files', name: 'Files', version: '0.4.0' },
          { id: 'backup' },
        ],
      }
      await select(JSON.stringify(inventory))
      await expect(region.getByRole('status')).toContainText('1 installed · 2 not installed')
      const containers = region.getByRole('group', { name: 'Containers', exact: true })
      const files = region.getByRole('group', { name: 'Files', exact: true })
      const backup = region.getByRole('group', { name: 'backup', exact: true })
      await expect(containers.getByText('Installed · same version')).toBeVisible()
      await expect(files.getByText('Not installed')).toBeVisible()
      await expect(backup.getByText('Inventory version: Not listed')).toBeVisible()
      await expect(backup.getByText('Not offered in the current catalog.')).toBeVisible()
      await expect(region.getByRole('status')).toContainText('2 with differences or unknowns')
      await expect(containers.getByText('Catalog · same version')).toBeVisible()
      await expect(files.getByText('Catalog · different version')).toBeVisible()
      const version = files.getByText(
        'Catalog version: ' + candidates[1]!.manifest.metadata.version,
      )
      await expect(version).toBeVisible()
      await capture('comparison-top')
      const reviewFiles = files.getByRole('button', { name: 'Review Files in Store' })
      for (const control of [
        'Clear review',
        'Refresh installed apps',
        'Refresh catalog',
        'Differences and unknowns only',
        'Review Containers in Store',
        'Review Files in Store',
      ]) {
        await page.keyboard.press('Tab')
        await expect(region.getByRole('button', { name: control })).toBeFocused()
      }
      await page.keyboard.press('Shift+Tab')
      await page.keyboard.press('Shift+Tab')
      await page.keyboard.press('Space')
      await expect(
        region.getByRole('button', { name: 'Differences and unknowns only' }),
      ).toHaveAttribute('aria-pressed', 'true')
      await expect(containers).toHaveCount(0)
      await page.keyboard.press('Tab')
      await expect(reviewFiles).toBeFocused()
      await capture('comparison-files')
      const enlarged = await page.addStyleTag({ content: 'html {font-size:200%}' })
      expect(await files.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
      await enlarged.evaluate((node) => (node as HTMLElement).remove())
      await page.keyboard.press('Enter')
      const backToReview = page.getByRole('button', { name: 'Back to migration review' })
      await expect(backToReview).toBeFocused()
      await expect(
        page.getByRole('heading', { name: 'Requested access', exact: true }),
      ).toBeVisible()
      await capture('package-detail')
      await page.keyboard.press('Enter')
      await expect(reviewFiles).toBeFocused()
      await expect(region.getByRole('status')).toContainText('1 installed · 2 not installed')
      await expect(containers).toHaveCount(0)
      await backup.scrollIntoViewIfNeeded()
      await capture('comparison-bottom')
      registryUnavailable = true
      catalogUnavailable = true
      const refreshRegistry = region.getByRole('button', { name: 'Refresh installed apps' })
      const refreshCatalog = region.getByRole('button', { name: 'Refresh catalog' })
      await refreshRegistry.click()
      await expect(refreshRegistry).toBeEnabled()
      await expect(region.getByRole('status')).toContainText('Installed status is not confirmed')
      await expect(files.getByText('Installed status unknown')).toBeVisible()
      await expect(containers.getByText('Installed status unknown')).toBeVisible()
      await expect(version).toBeVisible()
      await refreshCatalog.click()
      await expect(version).toHaveCount(0)
      await expect(refreshCatalog).toBeEnabled()
      await expect(reviewFiles).toBeDisabled()
      await expect(files.getByText('Catalog availability unknown.')).toBeVisible()
      await expect(backup.getByText('Not offered in the current catalog.')).toHaveCount(0)
      await capture('unconfirmed')
      registryUnavailable = false
      catalogUnavailable = false
      await refreshRegistry.click()
      await expect(region.getByRole('status')).toContainText('1 installed · 2 not installed')
      await refreshCatalog.click()
      await expect(reviewFiles).toBeEnabled()
      await expect(refreshCatalog).toBeFocused()
      await expect(version).toBeVisible()
      await expect(containers).toHaveCount(0)
      await region.getByRole('button', { name: 'Differences and unknowns only' }).click()
      await expect(containers).toBeVisible()
      duplicate = true
      await refreshCatalog.click()
      await expect(files.getByText('Catalog ID is ambiguous')).toBeVisible()
      await expect(reviewFiles).toHaveCount(0)
      await expect(version).toHaveCount(0)
      await expect(containers.getByText('Catalog · same version')).toBeVisible()
      await page.getByRole('button', { name: 'All applications' }).click()
      await expect(menu).toBeFocused()
      await expect(search).toHaveValue('containers')
      await expect(page.getByRole('button', { name: 'Installed', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await expect(counter).toHaveText('1 result for "containers"')
      await open()
      await expect(region.getByText('3 applications listed')).toBeVisible()
      await page.keyboard.press('Tab')
      await select(JSON.stringify({ applications: [] }))
      await expect(region.getByText('No applications listed')).toBeVisible()
      await capture('empty-inventory')
      await page.keyboard.press('Tab')
      await expect(region.getByRole('button', { name: 'Clear review' })).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(choose).toBeFocused()
      await expect(region.getByText('Choose an inventory to compare')).toBeVisible()
      expect(unexpected).toEqual([])
    },
  )
}

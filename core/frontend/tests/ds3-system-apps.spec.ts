import { readFile } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { parse } from 'yaml'

import { assertShellGeometry, preparePage } from './helpers'

for (const theme of ['light', 'dark'] as const) {
  test('DS3 system app compositions ' + theme, async ({ page }, info) => {
    test.skip(!['desktop', 'compact'].includes(info.project.name))
    await preparePage(page, theme)
    const candidates = await Promise.all(
      ['files', 'backup', 'containers'].map(async (id) => ({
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
    const capture = async (state: string) => {
      await page.evaluate(() => document.fonts.ready)
      await assertShellGeometry(page)
      const violations = (await new AxeBuilder({ page }).analyze()).violations
      expect(
        violations.filter((item) => ['serious', 'critical'].includes(item.impact ?? '')),
      ).toEqual([])
      await page.screenshot({ path: info.outputPath(state + '.png'), animations: 'disabled' })
    }
    await page.goto('/store')
    await expect(page.locator('[data-catalog-app="files"]')).toBeVisible()
    await expect(page.locator('[data-catalog-app="containers"]')).toBeVisible()
    await capture('store-catalog')
    await page.goto('/settings')
    await expect(
      page.getByRole('radio', { name: theme === 'dark' ? 'Dark' : 'Light', exact: true }),
    ).toBeChecked()
    await expect(page.locator('[data-preview-palette="dark"]').first()).toBeVisible()
    await capture('appearance')
    await page.getByRole('tab', { name: 'Storage' }).click()
    await expect(page.getByRole('heading', { name: 'Data space', exact: true })).toBeVisible()
    await capture('storage')
  })
}

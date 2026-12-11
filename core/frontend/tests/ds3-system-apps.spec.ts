import { readFile } from 'node:fs/promises'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { parse } from 'yaml'

import { assertBodySurface } from './body-surface-fixture'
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
    const install = page
      .locator('[data-catalog-app="files"]')
      .getByRole('button', { name: 'Install', exact: true })
    const open = page
      .locator('[data-catalog-app="containers"]')
      .getByRole('link', { name: 'Open', exact: true })
    const radius = (target: typeof open) =>
      target.evaluate((element) => {
        const css = getComputedStyle(element)
        return [
          css.borderTopLeftRadius,
          css.borderTopRightRadius,
          css.borderBottomRightRadius,
          css.borderBottomLeftRadius,
        ]
      })
    const openRadius = await radius(open)
    expect(openRadius).toEqual(await radius(install))
    console.log(
      'Store action radii',
      JSON.stringify({ theme, project: info.project.name, radius: openRadius }),
    )
    await expect(page.locator('[data-catalog-app]')).toHaveCount(3)
    await assertBodySurface(page.getByRole('region', { name: 'Store content' }))
    await capture('store-catalog')
    const hero = page.locator('[data-featured-details]')
    await hero.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Requested access' })).toBeVisible()
    await page.getByRole('button', { name: 'All applications' }).click()
    await expect(hero).toBeFocused()

    await page.goto('/settings')
    await expect(
      page.getByRole('radio', { name: theme === 'dark' ? 'Dark' : 'Light', exact: true }),
    ).toBeChecked()
    await expect(page.locator('[data-preview-palette="dark"]').first()).toBeVisible()
    await expect(page.getByRole('region', { name: 'Settings navigation' })).toHaveCSS(
      'background-color',
      'rgba(0, 0, 0, 0)',
    )
    await assertBodySurface(page.getByRole('region', { name: 'Settings content' }))
    await capture('appearance')
    await page.getByRole('tab', { name: 'Storage' }).click()
    await expect(page.getByRole('heading', { name: 'Data space', exact: true })).toBeVisible()
    await capture('storage')
    if (info.project.name === 'desktop') {
      for (const width of [600, 840]) {
        for (const fontSize of ['100%', '200%']) {
          await page.setViewportSize({ width, height: 900 })
          await page.evaluate((scale) => {
            document.documentElement.style.fontSize = scale
          }, fontSize)
          await page.getByRole('tab', { name: 'Appearance' }).click()
          await expect(page.getByRole('tablist', { name: 'Settings sections' })).toHaveAttribute(
            'aria-orientation',
            'horizontal',
          )
          const themeOption = page.getByRole('radio', { name: 'Light', exact: true })
          await themeOption.scrollIntoViewIfNeeded()
          await expect(themeOption).toBeInViewport({ ratio: 0.99 })
          const reset = page.getByRole('button', { name: 'Reset theme' })
          await reset.scrollIntoViewIfNeeded()
          await expect(reset).toBeInViewport({ ratio: 0.99 })
          await assertShellGeometry(page)
          await page.goto('/store')
          await page.evaluate((scale) => {
            document.documentElement.style.fontSize = scale
          }, fontSize)
          const app = page.locator('[data-catalog-app="containers"]')
          const open = app.getByRole('link', { name: 'Open' })
          await open.scrollIntoViewIfNeeded()
          await expect(open).toBeInViewport({ ratio: 0.99 })
          await app.locator('[data-catalog-details]').click()
          await expect(page.getByRole('heading', { name: 'Requested access' })).toBeVisible()
          await assertShellGeometry(page)
          await page.goto('/settings')
        }
      }
    }
  })
}

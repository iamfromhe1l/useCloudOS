import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

for (const theme of ['light', 'dark']) {
  for (const state of ['ready', 'empty', 'invalid', 'long-fields']) {
    test('Recipe preview ' + state + ' in ' + theme, async ({ page }, info) => {
      test.skip(
        !process.env.USECLOUD_RECIPE_STORYBOOK ||
          !['desktop', 'compact'].includes(info.project.name),
      )
      const unexpected: string[] = []
      await page.route('**/*', (route) => {
        const url = new URL(route.request().url())
        if (url.origin === 'http://127.0.0.1:6006' && !url.pathname.startsWith('/api/'))
          return route.continue()
        unexpected.push(url.origin + url.pathname)
        return route.abort()
      })
      // The test owns the axe run; prevent the Storybook addon from running concurrently.
      await page.goto(
        '/iframe.html?id=catalog-recipe-preview--' +
          state +
          '&globals=theme:' +
          theme +
          ';a11y.manual:true&viewMode=story',
      )
      const region = page.getByRole('region', { name: 'Catalog recipe preview' })
      await expect(region).toBeVisible()
      await expect(
        region.getByText('Read-only metadata. No packages will be downloaded or installed.'),
      ).toBeVisible()
      if (state === 'ready') {
        await expect(region.getByRole('group', { name: 'Example Reader' })).toContainText(
          'example-library',
        )
        await expect(region.getByRole('group', { name: 'Example Library' })).toContainText('1.2.0')
        await expect(
          region.getByText(
            /Publisher trust, compatibility and availability have not been verified/,
          ),
        ).toBeVisible()
      } else if (state === 'long-fields') {
        await expect(region.getByText('1 proposed application · Format 1')).toBeVisible()
        await expect(region.getByText('Example' + 'Library'.repeat(21))).toBeVisible()
        await expect(region.getByText('Storage' + 'Requirement'.repeat(20))).toBeVisible()
      } else if (state === 'empty') {
        await expect(region.getByText('No recipe selected')).toBeVisible()
      } else {
        await expect(region.getByRole('alert')).toContainText('Recipe not available')
      }
      await expect(region.getByRole('button')).toHaveCount(0)
      const { violations } = await new AxeBuilder({ page })
        .include('section[aria-label="Catalog recipe preview"]')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      expect(
        violations.filter(({ impact }) => impact === 'critical' || impact === 'serious'),
      ).toEqual([])
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true)
      expect(unexpected).toEqual([])
      if (process.env.USECLOUD_RECIPE_EVIDENCE) {
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({
          path: resolve(
            process.env.USECLOUD_RECIPE_EVIDENCE,
            state + '-' + info.project.name + '-' + theme + '.png',
          ),
          animations: 'disabled',
          fullPage: true,
        })
      }
    })
  }
}

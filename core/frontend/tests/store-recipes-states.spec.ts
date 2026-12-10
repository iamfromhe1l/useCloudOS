import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

for (const theme of ['light', 'dark']) {
  for (const state of ['empty', 'invalid']) {
    test('Store recipes ' + state + ' source in ' + theme, async ({ page }, info) => {
      test.skip(
        !process.env.USECLOUD_RECIPE_STORYBOOK ||
          !['compact', 'desktop'].includes(info.project.name),
      )
      const unexpected: string[] = []
      await page.route('**/*', (route) => {
        const url = new URL(route.request().url())
        if (url.origin === 'http://127.0.0.1:6006' && !url.pathname.startsWith('/api/'))
          return route.continue()
        unexpected.push(url.pathname)
        return route.abort()
      })
      await page.goto(
        '/iframe.html?id=catalog-store-recipes-states--' +
          state +
          '&globals=theme:' +
          theme +
          ';a11y.manual:true&viewMode=story',
      )
      if (state === 'empty') await expect(page.getByText('No local recipes')).toBeVisible()
      else {
        await page.getByRole('button', { name: 'Sample collection' }).click()
        await expect(page.getByRole('alert')).toContainText('Recipe not available')
      }
      const { violations } = await new AxeBuilder({ page })
        .include('#storybook-root')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      expect(
        violations.filter(({ impact }) => impact === 'critical' || impact === 'serious'),
      ).toEqual([])
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      )
      expect(unexpected).toEqual([])
      if (process.env.USECLOUD_STORE_RECIPES_EVIDENCE) {
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({
          path: resolve(
            process.env.USECLOUD_STORE_RECIPES_EVIDENCE,
            'source-' + state + '-' + info.project.name + '-' + theme + '.png',
          ),
          fullPage: true,
          animations: 'disabled',
        })
      }
    })
  }
}

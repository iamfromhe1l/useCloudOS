import { chromium, expect, test } from '@playwright/test'

import { setup } from './diff-fixture'
for (const theme of ['light', 'dark'] as const)
  for (const scale of ['normal', 'narrow'])
    test('diff recovery reflow ' + theme + ' ' + scale, async ({ baseURL }, info) => {
      const compact = info.project.name === 'compact'
      const type = scale === 'normal' ? info.project.name : compact ? 'zoom' : 'root'
      const ctx = await chromium.launchPersistentContext('', {
        channel: 'chromium',
        executablePath: process.env.USECLOUD_CHROMIUM,
        headless: true,
        viewport: scale === 'normal' ? info.project.use.viewport! : { width: 320, height: 844 },
        baseURL,
        reducedMotion: 'reduce',
        locale: 'en-US',
        timezoneId: 'UTC',
      })
      try {
        const page = ctx.pages()[0]!
        if (type === 'zoom') {
          await page.goto('chrome://settings/appearance')
          await page
            .locator('select')
            .filter({ has: page.locator('option', { hasText: '200%' }) })
            .first()
            .selectOption({ label: '200%' })
        }
        const { button, region, choose } = await setup(page, theme)
        if (type === 'root')
          await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
        if (type === 'zoom')
          expect(await page.evaluate(() => [innerWidth, devicePixelRatio])).toEqual([160, 2])
        await choose()
        await button('Compare').press('Enter')
        const row = region.getByRole('listitem').filter({ hasText: 'Notes/Plan.txt' })
        const shot = async (name: string) => {
          expect(await region.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
          await page.screenshot({
            path: info.outputPath(type + '-' + theme + '-' + name + '.png'),
            animations: 'disabled',
          })
        }
        await row.evaluate((e) => e.scrollIntoView({ block: 'center' }))

        await shot('after')
        await row.getByRole('button').first().press('Enter')
        const editor = region.getByRole('region', { name: 'Restore as a copy' })
        await editor.evaluate((e) => e.scrollIntoView({ block: 'start' }))
        await shot('editor')
        await expect(editor.getByLabel('Existing Shared folder')).toBeFocused()
        await editor.getByLabel('Existing Shared folder').fill('Recovered')
        await button('Review copy').focus()
        await expect(button('Review copy')).toBeInViewport()
        await shot('destination')
        await page.emulateMedia({ forcedColors: 'active' })
        await button('Close copy review').press('Enter')
        await expect(row.getByRole('button').first()).toBeFocused()
        await shot('forced')
      } finally {
        await ctx.close()
      }
    })

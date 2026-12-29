import { chromium, expect, test as base } from '@playwright/test'

import { compareFixture } from './compare-fixture'
const test = base.extend({
  page: async ({ viewport, baseURL }, runPage) => {
    const ctx = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      executablePath: process.env.USECLOUD_CHROMIUM,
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
  test('comparison zoom ' + theme, async ({ page, viewport }, info) => {
    const { trigger, button } = await compareFixture(page, theme)
    expect(await page.evaluate(() => innerWidth)).toBe(viewport!.width / 2)
    await trigger.press('Enter')
    await expect(button('Compare again')).toBeFocused()
    const region = page.getByRole('region', { name: 'Snapshot contents' })
    const result = region.getByText('3 → 125 bytes')
    await result.scrollIntoViewIfNeeded()
    await expect(result).toBeInViewport()
    await page.screenshot({ path: info.outputPath('zoom200.png') })
    expect(await region.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true)
    await page.keyboard.press('Tab')
    await expect(region.getByRole('checkbox', { name: 'Receipt.pdf' })).toBeFocused()
  })

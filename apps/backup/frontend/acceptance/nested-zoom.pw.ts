import { chromium, expect, test as base } from '@playwright/test'

import { openSnapshot } from './nested-fixture'
const test = base.extend({
  page: async ({ viewport, baseURL }, runPage) => {
    const ctx = await chromium.launchPersistentContext('', {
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
  test(theme, async ({ page, viewport }, info) => {
    await openSnapshot(page, theme)
    expect(await page.evaluate(() => innerWidth)).toBe(viewport!.width / 2)
    const trigger = page.getByRole('button', { name: 'Restore as a copy: Receipt.pdf' })
    await trigger.press('Enter')
    const region = page.getByRole('region', { name: 'Restore as a copy' })
    await expect(region.getByLabel('Existing Shared folder')).toBeFocused()
    await region.evaluate((e) => e.scrollIntoView({ block: 'start' }))
    await page.screenshot({ path: info.outputPath('zoom200.png') })
    expect(await region.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
    await page.route('**/api/apps/files/restore-copy?*', (route) => {
      const params = new URL(route.request().url()).searchParams
      expect(params.get('mode')).toBe('preview')
      return route.fulfill({ json: { source: params.get('source'), target: params.get('target') } })
    })
    await region.getByLabel('Existing Shared folder').fill('Recovered')
    await region.getByRole('button', { name: 'Review copy' }).press('Enter')
    const confirm = region.getByRole('button', { name: 'Confirm and create copy' })
    await confirm.focus()
    await expect(confirm).toBeInViewport()
    expect(await region.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath('confirm-zoom200.png') })
    await page.keyboard.press('Tab')
    await expect(region.getByRole('button', { name: 'Change destination' })).toBeFocused()
    await region.getByRole('button', { name: 'Close copy review' }).press('Enter')
    await expect(trigger).toBeFocused()
  })

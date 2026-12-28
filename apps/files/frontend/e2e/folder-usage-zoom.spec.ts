import { chromium, expect, test as base } from '@playwright/test'

import { mockApi, openFiles } from './files-fixtures'

const test = base.extend({
  page: async ({ viewport, baseURL }, runPage) => {
    const ctx = await chromium.launchPersistentContext('', {
      // The default headless shell lacks chrome://settings and cannot set browser zoom.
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
test('browser zoom doubles text and keeps actions reachable', async ({
  page,
  viewport,
  colorScheme,
}, info) => {
  await mockApi(page)
  await page.route('**/api/apps/files/folder-usage?*', (route) =>
    route.fulfill({
      json: {
        path: 'Projects',
        hidden: false,
        complete: true,
        totals: {
          bytes: 32,
          files: 1,
          folders: 1,
          largest: [{ name: 'Family archive — a long folder name', bytes: 32 }],
        },
      },
    }),
  )
  await openFiles(page, colorScheme ?? undefined)
  expect(await page.evaluate(() => innerWidth)).toBe(viewport!.width / 2)
  await page.getByRole('button', { name: 'Actions for Projects', exact: true }).press('Enter')
  await page.getByRole('menuitem', { name: 'Details', exact: true }).press('Enter')
  const panel = page.locator('[data-entry-details]')
  await panel.getByRole('button', { name: 'Calculate size' }).press('Enter')
  const child = panel.getByRole('button', { name: /Family archive/ })
  await expect(child).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(child).toBeFocused()
  await expect(child).toBeInViewport()
  await page.screenshot({ path: info.outputPath('zoom200.png') })
  expect(await panel.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true)
})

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

test.describe('narrow folder actions', () => {
  test.use({ viewport: { width: 320, height: 844 } })
  for (const [mode, runner] of [
    ['root', base],
    ['zoom', test],
  ] as const) {
    runner('keeps words whole at 200% ' + mode, async ({ page, colorScheme }, info) => {
      await mockApi(page)
      await openFiles(page, colorScheme ?? undefined)
      await page.getByRole('button', { name: 'Actions for Projects', exact: true }).press('Enter')
      await page.getByRole('menuitem', { name: 'Details', exact: true }).press('Enter')
      const panel = page.locator('[data-entry-details]')
      if (mode === 'root')
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '200%'
        })
      await page.evaluate(() => document.fonts.ready)
      expect(await page.evaluate(() => innerWidth)).toBe(mode === 'root' ? 320 : 160)
      await expect(panel.getByRole('button', { name: 'Close', exact: true })).toBeFocused()
      for (const name of ['Calculate size', 'Download folder']) {
        const action = panel.getByRole('button', { name, exact: true })
        await page.keyboard.press('Tab')
        await expect(action).toBeFocused()
        await expect(action).toBeInViewport()
        await action.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        await page.screenshot({ path: info.outputPath(mode + '-' + name.split(' ')[0] + '.png') })
        const lines = await action.evaluate((el) => {
          const text = el.lastChild!
          return [...text.textContent!.matchAll(/\S+/g)].map((word) => {
            const range = document.createRange()
            range.setStart(text, word.index)
            range.setEnd(text, word.index + word[0].length)
            return range.getClientRects().length
          })
        })
        expect.soft(lines, name).toEqual([1, 1])
        expect(await action.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
      }
      expect(await panel.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
    })
  }
})

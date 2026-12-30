import AxeBuilder from '@axe-core/playwright'
import { chromium, expect, type Page, test } from '@playwright/test'

import { preparePage } from './helpers'

// Full Chromium settings exercise layout zoom rather than a CSS transform.
const zoom = test.extend({
  page: async ({ baseURL }, runPage) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      executablePath: process.env.USECLOUD_CHROMIUM,
      baseURL,
      reducedMotion: 'reduce',
      timezoneId: 'UTC',
      locale: 'en-US',
    })
    try {
      const page = context.pages()[0]!
      await page.goto('chrome://settings/appearance')
      await page
        .locator('select')
        .filter({ has: page.locator('option', { hasText: '200%' }) })
        .first()
        .selectOption({ label: '200%' })
      await runPage(page)
    } finally {
      await context.close()
    }
  },
})

async function openReadings(page: Page, theme: string) {
  await preparePage(page, theme)
  await page.clock.install({ time: new Date('2026-10-14T20:43:00Z') })
  let reads = 0
  await page.route('**/api/v1/system/resources', (route) => {
    expect(route.request().method()).toBe('GET')
    reads++
    if (reads === 3 || reads === 4) return route.fulfill({ status: 503, json: {} })
    return route.fulfill({
      json: {
        cpu: { logical_cores: 4, usage_percent: reads === 1 ? 99 : reads === 2 ? 12 : 30 },
        memory: {
          total_bytes: 8 * 1024 ** 3,
          available_bytes: 5 * 1024 ** 3,
          used_bytes: 3 * 1024 ** 3,
          usage_percent: 37.5,
        },
      },
    })
  })
  await page.goto('/')
  const compact = await page.evaluate(() => innerWidth < 600)
  const opener = compact
    ? page.getByText('Technical details', { exact: true })
    : page.getByRole('button', { name: 'System resources' })
  await opener.press('Enter')
  await expect(page.getByText('99.0%', { exact: true })).toBeVisible()
  const panel = page.getByRole('region', { name: 'Resource timeline' })
  return { panel, opener, compact, reads: () => reads }
}

for (const theme of ['light', 'dark']) {
  for (const [mode, runner] of [
    ['normal', test],
    ['root', test],
    ['zoom', zoom],
  ] as const) {
    runner('Resource timeline ' + mode + ' ' + theme, async ({ page }, info) => {
      if (mode !== 'normal') await page.setViewportSize({ width: 320, height: 844 })
      const { panel, opener, compact, reads } = await openReadings(page, theme)
      if (mode === 'root')
        await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
      if (mode === 'zoom') expect(await page.evaluate(() => innerWidth)).toBe(160)
      const shot = async (stage: string) => {
        await panel.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        await page.screenshot({ path: info.outputPath(stage + '.png'), animations: 'disabled' })
      }
      await shot('idle')
      await panel.getByRole('combobox').focus()
      await page.keyboard.press('Tab')
      const start = panel.getByRole('button', { name: 'Start', exact: true })
      await expect(start).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(panel.getByText(/0 readings/)).toBeVisible()
      expect(reads()).toBe(1)
      const step = async (ms: number) => {
        await page.clock.runFor(ms)
      }
      await step(10500)
      const list = panel.getByRole('list')
      await expect(list.getByText('CPU 12.0%')).toBeVisible()
      expect(reads()).toBe(2)
      await step(10500)
      await expect.poll(reads).toBe(3)
      // Let React Query process each failed response before advancing its retry/interval.
      await expect(list.getByText(/Gap/)).toBeVisible()
      await step(1800)
      await expect.poll(reads).toBe(4)
      await expect(
        page.getByText(compact ? 'Failed to load system resources.' : 'Resources unavailable', {
          exact: true,
        }),
      ).toBeVisible()
      await step(10500)
      await expect(list.getByText('CPU 30.0%')).toBeVisible()
      await expect(panel.getByText('Min 12.0%')).toBeVisible()
      await expect(panel.getByText('Max 30.0%')).toBeVisible()
      const stop = panel.getByRole('button', { name: 'Stop', exact: true })
      await expect(stop).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(panel.getByRole('button', { name: 'Restart' })).toBeFocused()
      await expect(panel.getByText(/Stopped/)).toBeVisible()
      await shot('stopped')
      await list.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await page.screenshot({ path: info.outputPath('timeline.png'), animations: 'disabled' })
      expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      const scan = await new AxeBuilder({ page })
        .include('[aria-label="Resource timeline"]')
        .analyze()
      expect(
        scan.violations
          .filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))
          .map((v) => v.id),
      ).toEqual([])
      await page.emulateMedia({ forcedColors: 'active' })
      await list.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await page.screenshot({ path: info.outputPath('forced.png'), animations: 'disabled' })
      expect(reads()).toBe(5)
      if (compact) await opener.press('Enter')
      else {
        await page.keyboard.press('Escape')
        await expect(opener).toBeFocused()
      }
      await expect(panel).toHaveCount(0)
      await step(11000)
      expect(reads()).toBe(5)
      await opener.press('Enter')
      await expect(start).toBeVisible()
      await expect(list).toHaveCount(0)
    })
  }
}

test('Clears an active timeline on hide and does not resume it', async ({ page }) => {
  const { panel } = await openReadings(page, 'light')
  await panel.getByRole('combobox').selectOption('5')
  const start = panel.getByRole('button', { name: 'Start', exact: true })
  await start.press('Enter')
  await page.clock.runFor(11000)
  await expect(panel.getByText('CPU 12.0%')).toBeVisible()
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
    Reflect.deleteProperty(document, 'hidden')
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(start).toBeVisible()
  await expect(panel.getByRole('list')).toHaveCount(0)
  await page.clock.runFor(12000)
  await expect(panel.getByRole('list')).toHaveCount(0)
})

test('Session role change removes the timeline and stops its old consumer', async ({ page }) => {
  const { panel } = await openReadings(page, 'dark')
  await panel.getByRole('button', { name: 'Start', exact: true }).press('Enter')
  await page.clock.runFor(10500)
  await expect(panel.getByText('CPU 12.0%')).toBeVisible()
  await page.route('**/api/v1/session', (r) =>
    r.fulfill({ json: { id: 'development', role: 'user' } }),
  )
  const next = page.waitForEvent('framenavigated', (f) => f === page.mainFrame())
  await page.clock.fastForward(60001)
  await next
  await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeAttached()
  await expect(panel).toHaveCount(0)
  await expect(page.getByText('CPU 12.0%')).toHaveCount(0)
})

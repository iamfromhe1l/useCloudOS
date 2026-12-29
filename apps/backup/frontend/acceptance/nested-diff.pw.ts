import AxeBuilder from '@axe-core/playwright'
import { chromium, expect, type Locator, test } from '@playwright/test'

import { report, setup } from './diff-fixture'

async function checkDirection(region: Locator, reverse: boolean) {
  const from = reverse ? '10/3/2026' : '3/1/2026'
  const to = reverse ? '3/1/2026' : '10/3/2026'
  await expect(region.getByText('From snapshot · ' + from)).toBeVisible()
  await expect(region.getByText('To snapshot · ' + to)).toBeVisible()
  const rows = region.getByRole('listitem')
  await expect(rows.filter({ hasText: 'Empty' })).toContainText(reverse ? 'Removed' : 'Added')
  await expect(rows.filter({ hasText: 'Old.pdf' })).toContainText(reverse ? 'Added' : 'Removed')
}
for (const theme of ['light', 'dark'] as const) {
  test('diff keyboard ' + theme, async ({ page }, info) => {
    const { button, region, choose, calls } = await setup(page, theme)
    await page
      .getByRole('heading', { name: 'Restore points', exact: true })
      .evaluate((e) => e.scrollIntoView({ block: 'start' }))
    await page.screenshot({ path: info.outputPath('entry.png') })
    await choose()
    await button('Compare').press('Enter')
    await expect(button('Compare again')).toBeFocused()
    await expect(region.getByText('4 changes')).toBeVisible()
    await checkDirection(region, false)
    await expect(region.getByText('25 B → 25 B')).toBeVisible()
    await expect(region.getByText('Empty')).toBeVisible()
    await expect(region.getByText('4 B → Folder')).toBeVisible()
    await region.evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await page.screenshot({ path: info.outputPath('report.png') })
    await region.getByText('Empty').evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await page.screenshot({ path: info.outputPath('rows.png') })
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze()
      ).violations,
    ).toEqual([])
    await button('Close comparison').press('Enter')
    await expect(button('Compare snapshots')).toBeFocused()
    await expect(region.getByText('Empty')).toHaveCount(0)
    expect(calls).toHaveLength(1)
  })
}
test('diff reversed dates keyboard', async ({ page }, info) => {
  const { button, region, choose, calls } = await setup(page, 'dark')
  await choose(true)
  await button('Compare').press('Enter')
  await expect(button('Compare again')).toBeFocused()
  await checkDirection(region, true)
  await expect(region.getByText('Folder → 4 B')).toBeVisible()
  await region.evaluate((e) => e.scrollIntoView({ block: 'start' }))
  await page.screenshot({ path: info.outputPath('reverse.png') })
  expect(calls).toHaveLength(1)
})
test('diff interrupted and replaced', async ({ page }) => {
  const { date, button, region, choose, calls, respond, release } = await setup(page, 'dark')
  await choose()
  respond(0)
  await button('Compare').click()
  await expect.poll(() => calls.length).toBe(1)
  await button('Cancel').press('Enter')
  await expect(region.getByText('Comparison cancelled.')).toBeVisible()
  await button('Compare again').click()
  await expect.poll(() => calls.length).toBe(2)
  await date.selectOption('spring')
  await expect(button('Compare snapshots')).toBeVisible()
  release()
  await expect(region.getByText('Empty')).toHaveCount(0)
  expect(calls).toHaveLength(2)
})
test('diff fails closed', async ({ page }) => {
  const { button, region, choose, calls, respond } = await setup(page, 'light')
  await choose()
  await button('Compare').click()
  await expect(region.getByText('Empty')).toBeVisible()
  for (const [code, message] of [
    [403, 'Access denied.'],
    [409, 'Snapshots changed or busy. Check the dates again.'],
    [200, 'Comparison could not be verified.'],
    [503, 'Comparison unavailable.'],
  ] as const) {
    respond(code, { ...report, toRevision: report.fromRevision })
    await button('Compare again').press('Enter')
    await expect(region.getByText(message)).toBeVisible()
    await expect(region.getByText('Empty')).toHaveCount(0)
  }
  expect(calls).toHaveLength(5)
})
for (const theme of ['dark', 'light'] as const)
  test('diff narrow ' + theme, async ({ baseURL }, info) => {
    const zoom = info.project.name === 'compact'
    const ctx = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      executablePath: process.env.USECLOUD_CHROMIUM,
      headless: true,
      viewport: { width: 320, height: 844 },
      baseURL,
      locale: 'en-US',
      timezoneId: 'UTC',
      reducedMotion: 'reduce',
    })
    try {
      const page = ctx.pages()[0]!
      if (zoom) {
        await page.goto('chrome://settings/appearance')
        await page
          .locator('select')
          .filter({ has: page.locator('option', { hasText: '200%' }) })
          .first()
          .selectOption({ label: '200%' })
      }
      const { region, choose, button, calls } = await setup(page, theme)
      if (!zoom)
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '200%'
        })
      expect(await page.evaluate(() => innerWidth)).toBe(zoom ? 160 : 320)
      await choose(true)
      await button('Compare').press('Enter')
      await expect(button('Compare again')).toBeFocused()
      await expect(region.getByText('4 changes')).toBeVisible()
      await checkDirection(region, true)
      await region
        .getByText('From snapshot · 10/3/2026')
        .evaluate((e) => e.scrollIntoView({ block: 'start' }))
      await page.screenshot({ path: info.outputPath('direction.png') })
      await region.locator('summary').first().press('Enter')
      await expect(region.getByText(report.toRevision)).toBeVisible()
      await region.locator('summary').first().press('Enter')
      await button('Compare again').evaluate((e) => e.scrollIntoView({ block: 'start' }))
      expect(await region.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
      await page.screenshot({ path: info.outputPath(zoom ? 'zoom.png' : 'root.png') })
      expect(calls).toHaveLength(1)
    } finally {
      await ctx.close()
    }
  })

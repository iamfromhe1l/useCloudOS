import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { compareFixture } from './compare-fixture'
for (const theme of ['dark', 'light'] as const)
  test('compare ' + theme, async ({ page }, info) => {
    const { trigger, button, flow, calls } = await compareFixture(page, theme)
    const region = page.getByRole('region', { name: 'Snapshot contents' })
    const shot = async (name: string) => {
      await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' })
      expect(await region.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true)
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
            .analyze()
        ).violations,
      ).toEqual([])
    }
    await shot('initial')
    await trigger.press('Enter')
    await expect(button('Compare again')).toBeFocused()
    await expect(region.getByText('3 → 125 bytes')).toBeVisible()
    await expect(region.getByText('Same size')).toBeVisible()
    await expect(region.getByText('Contents were not compared.')).toBeVisible()
    await shot('result')
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    await button('Compare again').scrollIntoViewIfNeeded()
    await shot('root200')
    flow.mode = 'denied'
    await button('Compare again').press('Enter')
    await expect(region.getByText(/access to compare/i)).toBeVisible()
    await expect(region.getByText(/125 bytes/)).toHaveCount(0)
    await expect(trigger).toBeFocused()
    await shot('denied')
    flow.mode = 'legacy'
    await trigger.press('Enter')
    await expect(region.getByText(/does not support comparison/)).toBeVisible()
    await expect(region.getByText('Missing')).toHaveCount(0)
    expect(calls).toHaveLength(3)
  })

test('cancel and navigate before a late result', async ({ page }) => {
  const { flow, calls, button, trigger, release } = await compareFixture(page, 'dark')
  flow.mode = 'hold'
  await trigger.press('Enter')
  await expect.poll(() => calls.length).toBe(1)
  await button('Cancel comparison').press('Enter')
  await expect(trigger).toBeFocused()
  await expect(page.getByText('Comparison cancelled.')).toBeVisible()
  await trigger.press('Enter')
  await expect.poll(() => calls.length).toBe(2)
  await button('Up one folder').press('Enter')
  release()
  await expect(button('Scans')).toBeVisible()
  await button('Scans').press('Enter')
  await expect(trigger).toBeVisible()
  await expect(page.getByText(/125 bytes/)).toHaveCount(0)
  expect(calls).toHaveLength(2)
})

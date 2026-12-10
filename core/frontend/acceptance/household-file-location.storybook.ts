import { resolve } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

for (const theme of ['light', 'dark']) {
  test('Fictional document location and backup ' + theme, async ({ page }, info) => {
    const unexpected: string[] = []
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (
        url.origin === 'http://127.0.0.1:6006' &&
        !url.pathname.startsWith('/api/') &&
        route.request().method() === 'GET'
      )
        return route.continue()
      unexpected.push(route.request().method() + ' ' + url.pathname)
      return route.abort()
    })
    await page.goto(
      '/iframe.html?id=prototype-where-is-my-file--preview&globals=theme:' +
        theme +
        ';a11y.manual:true&viewMode=story',
    )
    const region = page.getByRole('region', { name: 'Where is my file?' })
    const calendar = region.getByRole('radio', { name: 'Calendar' })
    const recipes = region.getByRole('radio', { name: 'Recipes' })
    const timetable = region.getByRole('radio', { name: 'Timetable' })
    const capture = async (state: string) => {
      const { violations } = await new AxeBuilder({ page })
        .include('section[aria-label="Where is my file?"]')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      expect(violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([])
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      )
      const example = await region.getByRole('group', { name: 'Example document' }).boundingBox()
      expect(example).not.toBeNull()
      expect(example!.y + example!.height).toBeLessThanOrEqual(page.viewportSize()!.height)
      await expect(region.getByRole('link')).toHaveCount(0)
      await expect(region.getByRole('textbox')).toHaveCount(0)
      if (process.env.USECLOUD_FILE_LOCATION_EVIDENCE) {
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({
          path: resolve(
            process.env.USECLOUD_FILE_LOCATION_EVIDENCE,
            info.project.name + '-' + theme + '-' + state + '.png',
          ),
          animations: 'disabled',
        })
      }
    }
    await expect(region.getByText(/Fictional examples only/)).toBeVisible()
    await expect(calendar).toBeChecked()
    await expect(region.getByRole('heading', { name: 'Family calendar.pdf' })).toBeVisible()
    await expect(region.getByText('Shared storage / Household / Planning')).toBeVisible()
    await expect(region.getByText('Example copy recorded')).toBeVisible()
    await expect(region.getByText(/does not confirm that the copy is current/)).toBeVisible()
    await capture('recorded')

    await page.keyboard.press('Tab')
    await expect(calendar).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(recipes).toBeFocused()
    await page.keyboard.press('Space')
    await expect(recipes).toBeChecked()
    await expect(region.getByRole('heading', { name: 'Weekend recipe notes.txt' })).toBeVisible()
    await expect(region.getByText('Shared storage / Household / Recipes')).toBeVisible()
    await expect(region.getByText('Backup status unknown')).toBeVisible()
    await expect(region.getByText(/does not mean no backup exists/)).toBeVisible()
    await expect(region.getByText('Example copy recorded')).toHaveCount(0)
    await expect(region.getByRole('status')).toContainText('Last known backup unknown')
    await capture('backup-unknown')

    await page.keyboard.press('ArrowRight')
    await expect(timetable).toBeFocused()
    await page.keyboard.press('Space')
    await expect(timetable).toBeChecked()
    await expect(region.getByText('Location unknown', { exact: true })).toBeVisible()
    await expect(region.getByText(/does not mean the document is missing/)).toBeVisible()
    await expect(region.getByText('Example copy recorded')).toBeVisible()
    await expect(region.getByText('Shared storage / Household / Recipes')).toHaveCount(0)
    await expect(region.getByRole('status')).toContainText('Location unknown')
    await capture('location-unknown')

    await page.keyboard.press('Home')
    await expect(calendar).toBeFocused()
    await page.keyboard.press('Space')
    await expect(calendar).toBeChecked()
    await expect(region.getByRole('heading', { name: 'Family calendar.pdf' })).toBeVisible()
    expect(unexpected).toEqual([])
  })
}

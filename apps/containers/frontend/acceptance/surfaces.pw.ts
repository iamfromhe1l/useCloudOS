import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

import { preparePage } from '../../../../core/frontend/tests/helpers'

for (const theme of ['light', 'dark']) {
  test('container workspace in ' + theme, async ({ page }, info) => {
    await preparePage(page, theme)
    const capture = async (name: string) => {
      const output = process.env.CONTAINERS_BROWSER_EVIDENCE
      if (!output) return
      await mkdir(output, { recursive: true })
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({
        path: join(output, info.project.name + '-' + theme + '-' + name + '.png'),
      })
    }
    await page.goto('/apps/containers')
    await expect(page.getByRole('region', { name: 'Container states' })).toContainText('1 Running')
    await capture('inventory')
    await page.getByRole('link', { name: 'View details for example-container' }).click()
    await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible()
    await page.getByText('Technical details', { exact: true }).click()
    await expect(page.getByText('container-123', { exact: true })).toBeVisible()
    await capture('details')
    await page.getByRole('tab', { name: 'Overview' }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('tab', { name: 'Stats' })).toBeFocused()
    await expect(page.getByRole('region', { name: 'Container stats' })).toBeVisible()
    await capture('stats')
    await page.keyboard.press('End')
    await expect(page.getByRole('region', { name: 'Container logs' })).toBeVisible()
    await page.getByRole('link', { name: 'Back to containers' }).click()
    const search = page.getByRole('textbox', { name: 'Search containers by name or image' })
    await search.fill('missing')
    await expect(page.getByRole('heading', { name: 'No matches' })).toBeVisible()
    await capture('no-matches')
    await page.getByRole('button', { name: 'Reset all' }).click()
    await expect(search).toBeFocused()
    await expect(page.getByRole('heading', { name: 'example-container' })).toBeVisible()
  })
}

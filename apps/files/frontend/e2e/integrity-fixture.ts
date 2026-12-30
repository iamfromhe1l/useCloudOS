import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

import { mockApi, openFiles } from './files-fixtures'

export async function details(page: Page, theme?: string) {
  await mockApi(page)
  await openFiles(page, theme)
  await page.getByRole('button', { name: 'Actions for Notes.md', exact: true }).press('Enter')
  await page.getByRole('menuitem', { name: 'Details', exact: true }).press('Enter')
  const panel = page.locator('[data-entry-details]')
  await expect(panel.getByRole('button', { name: 'Close', exact: true })).toBeFocused()
  await page.evaluate(() => document.fonts.ready)
  const section = panel.getByRole('region', { name: 'File integrity' })
  await expect(
    section.getByText('Reads the current file · Up to 128 MiB', { exact: true }),
  ).toBeVisible()
  return section
}
export async function capture(page: Page, name: string) {
  const panel = page.locator('[data-entry-details]')
  expect(await panel.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
  await page.screenshot({ path: test.info().outputPath(name + '.png'), animations: 'disabled' })
}
export async function accessible(page: Page) {
  const scan = await new AxeBuilder({ page })
    .include('usecloud-files-v0-7-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(scan.violations).toEqual([])
}

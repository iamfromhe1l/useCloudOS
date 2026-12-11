import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { filesFixture } from './files-fixture'
import { assertHostedAppHeight, assertShellGeometry } from './helpers'

const filename = 'House insurance.pdf'
const entries = [
  ['Family', 'directory', 0],
  ['Home & bills', 'directory', 0],
  ['Photos', 'directory', 0],
  [filename, 'file', 2_400_000],
  ['Kitchen photo.jpg', 'file', 3_800_000],
  ['School calendar.csv', 'file', 14200],
  ['Warranty notes.txt', 'file', 3200],
  ['Weekend plans.txt', 'file', 4096],
].map(([name, kind, size]) => ({
  name,
  path: 'Documents/' + name,
  kind,
  size,
  modifiedAt: '2026-12-09T09:12:00Z',
}))

for (const theme of ['light', 'dark'] as const) {
  test('DS3 Files actual window ' + theme, async ({ page }, info) => {
    test.skip(!['desktop', 'compact'].includes(info.project.name))
    await filesFixture(page, theme)
    const unexpected: string[] = []
    await page.route('**/api/apps/files/entries?*', (route) => {
      if (route.request().method() !== 'GET') {
        unexpected.push(route.request().method())
        return route.abort()
      }
      const path = new URL(route.request().url()).searchParams.get('path') ?? ''
      const visible =
        path === 'Documents'
          ? entries
          : path === ''
            ? [
                {
                  name: 'Documents',
                  path: 'Documents',
                  kind: 'directory',
                  size: 0,
                  modifiedAt: '2026-12-09T09:12:00Z',
                },
              ]
            : []
      return route.fulfill({
        json: { entries: visible, total: visible.length, offset: 0, limit: 100 },
      })
    })
    await page.route('**/api/apps/files/root', (route) =>
      route.fulfill({
        json: {
          name: 'Shared storage',
          writable: true,
          totalBytes: 64 * 1024 ** 3,
          availableBytes: 30 * 1024 ** 3,
          maxUploadBytes: 1024 ** 2,
        },
      }),
    )
    await page.route('**/api/apps/files/content?*', (route) => {
      unexpected.push('Unexpected content request')
      return route.abort()
    })
    const capture = async (state: string, modal = false) => {
      await page.evaluate(() => document.fonts.ready)
      if (modal) {
        // The actual modal intentionally hides the shell from the accessibility tree.
        const dialog = page.getByRole('dialog', { name: 'Entry details' })
        await expect(dialog).toBeInViewport({ ratio: 1 })
        await expect(dialog.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 })
        await expect(page.getByRole('banner', { name: 'System bar' })).toHaveCount(0)
      } else await assertShellGeometry(page)
      const { violations } = await new AxeBuilder({ page }).analyze()
      expect(
        violations.filter(({ impact }) => impact === 'serious' || impact === 'critical'),
      ).toEqual([])
      await page.screenshot({ path: info.outputPath(state + '.png'), animations: 'disabled' })
    }
    await page.goto('/apps/files')
    const list = page.getByRole('list', { name: 'Files and folders' })
    await list.getByRole('button', { name: 'Documents', exact: true }).click()
    const row = list.getByRole('button', { name: filename, exact: true })
    await expect(row).toBeVisible()
    await assertHostedAppHeight(page, 'files')
    await expect(row.locator('[data-file-tone]')).toHaveAttribute('data-file-tone', 'secondary')
    await row.click()
    await capture('selected-list')
    const action = list.getByRole('button', { name: 'Actions for ' + filename })
    await action.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('menuitem', { name: 'Details', exact: true }).click()
    const detail =
      info.project.name === 'desktop'
        ? page.getByRole('complementary', { name: 'Entry details' })
        : page.getByRole('dialog', { name: 'Entry details' })
    const close = detail.getByRole('button', { name: 'Close' })
    await expect(close).toBeFocused()
    await expect(detail.getByText(filename, { exact: true })).toBeVisible()
    await expect(detail.getByText('Documents/' + filename, { exact: true })).toBeVisible()
    if (info.project.name === 'desktop') {
      await expect(page.getByRole('dialog', { name: 'Entry details' })).toHaveCount(0)
      const listBox = await list.boundingBox()
      const panelBox = await detail.boundingBox()
      const metadataRegion = await page.getByRole('region', { name: 'File metadata' }).boundingBox()
      expect(listBox!.x + listBox!.width).toBeLessThanOrEqual(panelBox!.x)
      expect(panelBox!.height).toBeGreaterThanOrEqual(metadataRegion!.height - 1)
    }
    await capture('entry-details', info.project.name === 'compact')
    await page.keyboard.press('Escape')
    await expect(action).toBeFocused()
    await assertShellGeometry(page)
    expect(unexpected).toEqual([])
  })
}

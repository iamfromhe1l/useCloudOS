import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { filesFixture } from './files-fixture'

for (const theme of ['dark', 'light']) {
  test('Home hands off only after an explicit choice in ' + theme, async ({ page }, info) => {
    await filesFixture(page, theme)
    const requests: string[] = []
    page.on('request', (request) => {
      if (request.url().includes('/api/apps/'))
        requests.push(request.method() + ' ' + new URL(request.url()).pathname)
    })
    const writes: string[] = []
    await page.route('**/api/apps/files/entries?*', (route) => {
      const inside = new URL(route.request().url()).searchParams.get('path') === 'Receipts'
      const entries =
        inside && !writes.length
          ? []
          : [
              {
                name: inside ? 'Receipt.txt' : 'Receipts',
                path: inside ? 'Receipts/Receipt.txt' : 'Receipts',
                kind: inside ? 'file' : 'directory',
                size: 5,
                modifiedAt: '2026-12-10T12:00:00Z',
              },
            ]
      return route.fulfill({ json: { entries, total: entries.length, offset: 0, limit: 100 } })
    })
    await page.route('**/api/apps/files/content?*', (route) => {
      writes.push(
        route.request().method() + ' ' + new URL(route.request().url()).searchParams.get('path'),
      )
      return route.fulfill({ status: 204 })
    })
    await page.goto('/')
    const summary = page.getByText('Household archive', { exact: true })
    await summary.press('Enter')
    const link = page.getByRole('link', { name: 'Open Files to choose a folder' })
    await expect(page.getByRole('link', { name: 'Browse files' })).toHaveCount(0)
    await expect(page.getByText(/visible to others with access/)).toBeVisible()
    await expect(page.getByText(/temporary shortcut moves/)).toBeHidden()
    await expect(link).toHaveAttribute('href', '/apps/files')
    await expect(page.getByText(/does not confirm a backup/)).toBeVisible()
    await page.keyboard.press('Tab')
    await expect(link).toBeFocused()
    await page.evaluate(() => document.fonts.ready)
    const capture = async (name: string) => {
      if (process.env.HAR_CAPTURE)
        await page.screenshot({
          path:
            process.env.HAR_CAPTURE + '/' + info.project.name + '-' + theme + '-' + name + '.png',
          animations: 'disabled',
        })
    }
    await capture('guide')
    const result = await new AxeBuilder({ page }).analyze()
    expect(result.violations.map((v) => v.id)).toEqual([])
    expect(requests).toEqual([])
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/apps\/files$/)
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await button('Receipts').press('Enter')
    await button('View').press('Enter')
    await page.getByRole('menuitem', { name: 'Use this folder as session inbox' }).press('Enter')
    await expect(button('Refresh inbox')).toBeVisible()
    expect(requests.every((r) => r.startsWith('GET '))).toBe(true)
    const chooser = page.waitForEvent('filechooser')
    await button('Upload files').press('Enter')
    await (
      await chooser
    ).setFiles({ name: 'Receipt.txt', mimeType: 'text/plain', buffer: Buffer.from('draft') })
    await expect(page.getByRole('dialog').getByText(/Upload complete/)).toBeVisible()
    expect(writes).toEqual(['PUT Receipts/Receipt.txt'])
    await button('Close').press('Enter')
    await expect(button('Receipt.txt')).toBeVisible()
    await capture('folder')
  })
}
test('Shared guidance follows effective permissions and the offline gate', async ({
  page,
  context,
}) => {
  const permissions: string[] = []
  await filesFixture(page, 'dark', false, () => permissions)
  await page.goto('/')
  const summary = page.getByText('Household archive', { exact: true })
  await summary.press('Enter')
  await expect(page.getByText(/cannot browse Shared storage/)).toBeVisible()
  await expect(page.getByRole('link', { name: /Open Files to/ })).toHaveCount(0)
  permissions.push('storage.shared.read')
  await page.reload()
  await summary.press('Enter')
  await expect(page.getByText(/Uploads require write access/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open Files to browse' })).toBeVisible()
  await context.setOffline(true)
  await expect(page.getByRole('dialog', { name: 'You’re offline' })).toBeVisible()
  await expect(page.locator('dialog:modal')).toBeFocused()
  const browse = page.getByRole('link', { name: 'Open Files to browse' })
  await browse.focus()
  await expect(browse).not.toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/$/)
})

test('archive reflows with doubled text and keyboard disclosure', async ({ page }) => {
  await filesFixture(page, 'dark')
  await page.goto('/')
  await page.addStyleTag({ content: 'html { font-size: 200% }' })
  const summary = page.getByText('Household archive', { exact: true })
  await summary.press('Enter')
  const link = page.getByRole('link', { name: 'Open Files to choose a folder' })
  await page.keyboard.press('Tab')
  await expect(link).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByText('Sort later', { exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByText(/temporary shortcut moves/)).toBeVisible()
  const guide = page.locator('[data-household-archive]')
  expect(await guide.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
  await summary.press('Enter')
  await expect(page.getByRole('link', { name: 'Browse files' })).toBeVisible()
})

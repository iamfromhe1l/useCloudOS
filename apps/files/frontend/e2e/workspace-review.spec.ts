import { expect, test } from '@playwright/test'

import { ENTRIES, mockApi, openFiles } from './files-fixtures'

test('details follow layout boundaries and request content only on preview', async ({
  page,
  colorScheme,
}, info) => {
  const requests = await mockApi(page)
  await openFiles(page, colorScheme ?? undefined)
  const opener = page.getByRole('button', { name: 'Actions for Notes.md' })
  await opener.press('Enter')
  await page.getByRole('menuitem', { name: 'Details', exact: true }).press('Enter')
  const panel = page.locator('[data-entry-details]')
  const close = panel.getByRole('button', { name: 'Close' })
  await expect(close).toBeFocused()
  await expect(panel.getByText('Notes.md', { exact: true })).toHaveCount(1)
  const preview = panel.getByRole('button', { name: 'Preview text' })
  await expect(preview).toBeVisible()
  expect(requests.filter((r) => r.pathname.endsWith('/content'))).toHaveLength(0)
  await preview.press('Enter')
  const modal = page.getByRole('dialog', { name: 'Text preview' })
  await expect(modal.getByText(/Обновление проекта/)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(preview).toBeFocused()
  expect(requests.filter((r) => r.pathname.endsWith('/content'))).toHaveLength(1)
  await close.focus()
  for (const width of [1024, 1023, 840, 839, 1024]) {
    await page.setViewportSize({ width, height: 844 })
    await expect(page.getByRole('region', { name: 'Storage navigation' })).toHaveCount(
      width >= 840 ? 1 : 0,
    )
    await expect(
      page.getByRole(width >= 1024 ? 'complementary' : 'dialog', { name: 'Entry details' }),
    ).toBeVisible()
    await expect(close).toBeFocused()
    await expect(close).toBeInViewport({ ratio: 1 })
  }
  await page.screenshot({ path: info.outputPath('inspector.png') })
  await page.keyboard.press('Escape')
  await expect(opener).toBeFocused()
  await opener.press('Enter')
  await page.getByRole('menuitem', { name: 'Details', exact: true }).press('Enter')
  await page.locator('usecloud-files-v0-7-0').evaluate((host) => {
    const app = host as import('@usecloud/app-sdk').ApplicationElement
    app.host = { ...app.host, permissions: [] }
  })
  await expect(panel).toHaveCount(0)
  await expect(page.getByText(/Shared storage permission is required/)).toBeVisible()
  expect(requests.every((r) => r.method === 'GET')).toBe(true)
})

test('Shared workspace keeps four rows and file commands usable with Family available', async ({
  page,
  colorScheme,
}, info) => {
  const unexpected: string[] = []
  await page.route('**/api/apps/files/**', (r) => {
    const url = new URL(r.request().url())
    if (r.request().method() === 'GET') {
      if (url.pathname.endsWith('/root'))
        return r.fulfill({
          json: {
            name: 'Shared storage',
            writable: true,
            totalBytes: 4096,
            availableBytes: 1024,
            maxUploadBytes: 1024,
          },
        })
      if (url.pathname.endsWith('/entries'))
        return r.fulfill({
          json: { entries: ENTRIES, total: ENTRIES.length, offset: 0, limit: 100 },
        })
    }
    unexpected.push(url.pathname)
    return r.abort()
  })
  await page.goto('/e2e/fixture.html?family&theme=' + colorScheme)
  const list = page.getByRole('list', { name: 'Files and folders' })
  const area = page.getByRole('group', { name: 'File area' })
  const storage = area.getByRole('button', { name: 'Shared storage', exact: true })
  await expect(storage).toHaveAttribute('aria-pressed', 'true')
  await storage.focus()
  for (const name of ['My files', 'Shared with me']) {
    const item = area.getByRole('button', { name, exact: true })
    await expect(item).toHaveAttribute('aria-pressed', 'false')
    await page.keyboard.press('Tab')
    await expect(item).toBeFocused()
  }
  await expect(list.getByRole('listitem')).toHaveCount(4)
  await expect(page.getByRole('button', { name: 'Upload files' })).toBeInViewport({ ratio: 1 })
  for (const item of await list.getByRole('listitem').all())
    await expect(item).toBeInViewport({ ratio: 1 })
  for (const name of [
    'My files',
    'Shared with me',
    'Upload folder',
    'New folder',
    'Select items',
    'View',
  ]) {
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible()
  }
  await page.screenshot({ path: info.outputPath('locations.png') })
  const opener = page.getByRole('button', { name: 'Actions for Notes.md' })
  await opener.press('Enter')
  await page.getByRole('menuitem', { name: 'Delete' }).press('Enter')
  const confirm = page.getByRole('alertdialog', { name: 'Delete entry' })
  await expect(confirm.getByText(/Deletion is permanent/)).toBeVisible()
  await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(opener).toBeFocused()
  await page.getByRole('button', { name: 'Select items' }).press('Enter')
  await list.getByRole('button', { name: 'Notes.md', exact: true }).press('Enter')
  await expect(page.getByText(/1 item selected/)).toBeVisible()
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
  await expect(list.locator('[data-selected=true]')).toHaveCSS('outline-style', 'solid')
  await page.screenshot({ path: info.outputPath('selection-forced.png') })
  expect(unexpected).toEqual([])
})

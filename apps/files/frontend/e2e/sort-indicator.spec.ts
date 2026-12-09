import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { mockApi, openFiles } from './files-fixtures'

test('marks the active sort column and announces the sort direction', async ({
  page,
  colorScheme,
}) => {
  await mockApi(page)
  await openFiles(page, colorScheme ?? undefined)

  await expect(page.getByRole('list', { name: 'Files and folders' })).toBeVisible()
  await expect(page.getByText('Sorted by name, A to Z')).toHaveCount(1)

  await page.getByRole('button', { name: 'View', exact: true }).click()
  await page.getByRole('menuitemradio', { name: 'Size', exact: true }).click()
  await expect(page.getByText('Sorted by size, largest first')).toHaveCount(1)
  await expect(page.getByText('Sorted by name, A to Z')).toHaveCount(0)

  await page.getByRole('button', { name: 'View', exact: true }).click()
  await page.getByRole('menuitemradio', { name: 'Modified', exact: true }).click()
  await expect(page.getByText('Sorted by modified, newest first')).toHaveCount(1)

  const axe = await new AxeBuilder({ page })
    .include('usecloud-files-v0-4-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(axe.violations).toEqual([])
})

test('explains a read-only empty folder without suggesting uploads', async ({
  page,
  colorScheme,
}) => {
  await page.route('**/api/apps/files/**', async (route) => {
    const url = new URL(route.request().url())
    if (route.request().method() !== 'GET') return route.fulfill({ status: 405 })
    if (url.pathname.endsWith('/root'))
      return route.fulfill({
        json: {
          name: 'Shared storage',
          writable: false,
          availableBytes: 2 ** 20,
          totalBytes: 2 ** 21,
          maxUploadBytes: 2 ** 20,
        },
      })
    if (url.pathname.endsWith('/entries'))
      return route.fulfill({ json: { entries: [], total: 0, offset: 0, limit: 100 } })
    return route.fulfill({ status: 404 })
  })
  await page.goto(
    '/e2e/fixture.html?readonly=1&theme=' + (colorScheme === 'light' ? 'light' : 'dark'),
  )
  await expect(page.getByText('No files here')).toBeVisible()
  await expect(
    page.getByText('Shared storage is read-only, so files cannot be added here.'),
  ).toBeVisible()
  await expect(page.getByText('Upload a file or create a folder to get started.')).toHaveCount(0)
})

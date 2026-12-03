import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const entry = (name: string, kind = 'file') => ({
  name,
  path: name,
  kind,
  size: 12,
  modifiedAt: '2024-01-02T00:00:00Z',
})

test('reviews and duplicates selected regular files without replacing a conflicting entry', async ({
  page,
  colorScheme,
}) => {
  const entries = [
    entry('Projects', 'directory'),
    entry('Budget.csv'),
    entry('Notes.txt'),
    entry('Notes copy.txt'),
  ]
  const copied: { source: string; name: string }[] = []
  const writes: string[] = []
  await page.route('**/api/apps/files/**', async (route) => {
    const url = new URL(route.request().url())
    const method = route.request().method()
    if (method === 'GET' && url.pathname.endsWith('/root'))
      return route.fulfill({
        json: {
          name: 'Shared storage',
          writable: true,
          availableBytes: 2 ** 20,
          totalBytes: 2 ** 21,
          maxUploadBytes: 2 ** 20,
        },
      })
    if (method === 'GET' && url.pathname.endsWith('/entries'))
      return route.fulfill({ json: { entries, total: entries.length, offset: 0, limit: 100 } })
    writes.push(method + ' ' + url.pathname)
    if (method !== 'POST' || !url.pathname.endsWith('/copy')) return route.fulfill({ status: 405 })
    const body = route.request().postDataJSON() as { source: string; name: string }
    copied.push(body)
    if (body.source === 'Budget.csv')
      return route.fulfill({
        status: 409,
        json: { error: { code: 'ALREADY_EXISTS', message: 'Already exists' } },
      })
    entries.push(entry(body.name))
    return route.fulfill({ status: 204 })
  })
  await page.goto('/e2e/fixture.html?theme=' + (colorScheme === 'light' ? 'light' : 'dark'))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await expect(button('Budget.csv')).toBeVisible()
  await button('Select items').click()
  await button('Projects').click()
  await button('Budget.csv').click()
  await expect(button('Duplicate files')).toBeDisabled()
  await expect(
    page.getByText('Select up to 10 regular files, without folders or links.'),
  ).toBeVisible()
  await button('Projects').click()
  await button('Notes.txt').click()
  await button('Duplicate files').click()
  const modal = page.getByRole('dialog', { name: 'Duplicate files', exact: true })
  await expect(modal.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await expect(modal.getByText('Copy as: Notes copy 2.txt')).toBeVisible()
  await expect(modal.getByText('Copy as: Budget copy.csv')).toBeVisible()
  expect(writes).toEqual([])
  const axe = await new AxeBuilder({ page })
    .include('usecloud-files-v0-3-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(axe.violations).toEqual([])
  await modal.getByRole('button', { name: 'Create 2 copies' }).click()
  await expect(modal.getByRole('status')).toHaveText('1 of 2 copied')
  await expect(modal.getByText('Skipped: name already exists')).toBeVisible()
  await expect(modal.getByText('Copied', { exact: true })).toBeVisible()
  await modal.getByRole('button', { name: 'Close' }).click()
  await expect(button('Duplicate files')).toBeFocused()
  await expect(button('Notes copy 2.txt')).toBeVisible()
  expect(copied).toEqual([
    { source: 'Budget.csv', name: 'Budget copy.csv' },
    { source: 'Notes.txt', name: 'Notes copy 2.txt' },
  ])
  expect(writes).toEqual(['POST /api/apps/files/copy', 'POST /api/apps/files/copy'])
})

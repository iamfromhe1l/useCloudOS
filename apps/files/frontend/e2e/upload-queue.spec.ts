import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test('uploads multiple files in order and reports a conflict without replacing it', async ({
  page,
  colorScheme,
}) => {
  const sent: { path: string; content: string }[] = []
  const entry = (name: string) => ({
    name,
    path: name,
    kind: 'file',
    size: 12,
    modifiedAt: '2024-01-02T00:00:00Z',
  })
  const entries = [entry('Existing.txt')]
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
    if (method !== 'PUT' || !url.pathname.endsWith('/content'))
      return route.fulfill({ status: 405 })
    const path = url.searchParams.get('path') ?? ''
    sent.push({ path, content: route.request().postData() ?? '' })
    if (path === 'Existing.txt')
      return route.fulfill({
        status: 409,
        json: {
          error: { code: 'ALREADY_EXISTS', message: 'An entry with this name already exists' },
        },
      })
    entries.push(entry(path))
    return route.fulfill({ status: 204 })
  })
  await page.goto('/e2e/fixture.html?theme=' + (colorScheme === 'light' ? 'light' : 'dark'))
  const trigger = page.getByRole('button', { name: 'Upload files', exact: true })
  await expect(trigger).toBeEnabled()
  const filePicker = page.waitForEvent('filechooser')
  await trigger.click()
  await (
    await filePicker
  ).setFiles([
    { name: 'First.txt', mimeType: 'text/plain', buffer: Buffer.from('file 1') },
    { name: 'Existing.txt', mimeType: 'text/plain', buffer: Buffer.from('do not replace') },
    { name: 'Last.txt', mimeType: 'text/plain', buffer: Buffer.from('file 3') },
  ])
  const modal = page.getByRole('dialog', { name: 'Upload files' })
  await expect(modal.getByRole('status')).toHaveText('2 of 3 uploaded')
  await expect(modal.getByText('An entry with this name already exists')).toBeVisible()
  expect(sent).toEqual([
    { path: 'First.txt', content: 'file 1' },
    { path: 'Existing.txt', content: 'do not replace' },
    { path: 'Last.txt', content: 'file 3' },
  ])
  const axe = await new AxeBuilder({ page })
    .include('usecloud-files-v0-5-0')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(axe.violations).toEqual([])
  await modal.getByRole('button', { name: 'Close' }).click()
  await expect(trigger).toBeFocused()
  await expect(page.getByRole('button', { name: 'First.txt', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Last.txt', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Existing.txt', exact: true })).toHaveCount(1)
})

test('continues an active upload queue through a background list failure', async ({
  page,
  colorScheme,
}) => {
  let listUnavailable = false
  const uploads: string[] = []
  const first = Promise.withResolvers<void>()
  const start = Date.now()
  await page.clock.setFixedTime(start)
  await page.route('**/api/apps/files/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/root'))
      return route.fulfill({
        json: {
          name: 'Shared storage',
          writable: true,
          availableBytes: 2 ** 20,
          totalBytes: 2 ** 21,
          maxUploadBytes: 2 ** 20,
        },
      })
    if (url.pathname.endsWith('/entries'))
      return listUnavailable
        ? route.fulfill({
            status: 503,
            json: { error: { code: 'UNAVAILABLE', message: 'Synthetic list failure' } },
          })
        : route.fulfill({ json: { entries: [], total: 0, offset: 0, limit: 100 } })
    if (route.request().method() !== 'PUT') return route.fulfill({ status: 405 })
    const path = url.searchParams.get('path') ?? ''
    uploads.push(path)
    if (path === 'First.txt') await first.promise
    await route.fulfill({ status: 204 })
  })
  await page.goto('/e2e/fixture.html?theme=' + colorScheme)
  await expect(page.getByRole('button', { name: 'Upload files', exact: true })).toBeEnabled()
  await page.getByLabel('Choose files to upload').setInputFiles([
    { name: 'First.txt', mimeType: 'text/plain', buffer: Buffer.from('first') },
    { name: 'Second.txt', mimeType: 'text/plain', buffer: Buffer.from('second') },
  ])
  const modal = page.getByRole('dialog', { name: 'Upload files' })
  try {
    await expect.poll(() => uploads).toEqual(['First.txt'])
    listUnavailable = true
    await page.clock.setFixedTime(start + 6000)
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
    await expect(page.getByText('Synthetic list failure')).toBeVisible()
    await expect(modal.getByRole('button', { name: 'Cancel upload' })).toBeEnabled()
  } finally {
    first.resolve()
  }
  await expect(modal.getByRole('status')).toHaveText('2 of 2 uploaded')
  expect(uploads).toEqual(['First.txt', 'Second.txt'])
  await modal.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('button', { name: 'Upload files', exact: true })).toBeDisabled()
})

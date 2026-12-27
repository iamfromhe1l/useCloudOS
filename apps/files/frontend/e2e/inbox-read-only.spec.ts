import { expect, test } from '@playwright/test'

test('read-only inbox previews a document and forgets the shortcut after reload', async ({
  page,
  colorScheme,
}) => {
  const calls: string[] = []
  await page.route('**/api/apps/files/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    calls.push(req.method() + ' ' + url.pathname)
    if (req.method() !== 'GET') return route.abort()
    if (url.pathname.endsWith('/root'))
      return route.fulfill({
        json: {
          name: 'Shared storage',
          writable: true,
          totalBytes: 2048,
          availableBytes: 1024,
          maxUploadBytes: 1024,
        },
      })
    const path = url.searchParams.get('path')
    if (url.pathname.endsWith('/content') && path === 'Intake/Draft.txt')
      return route.fulfill({ body: 'Synthetic document', contentType: 'text/plain' })
    if (!url.pathname.endsWith('/entries')) throw Error(url.pathname)
    const item = path
      ? { name: 'Draft.txt', path: 'Intake/Draft.txt', kind: 'file' }
      : { name: 'Intake', path: 'Intake', kind: 'directory' }
    return route.fulfill({
      json: {
        entries: [{ ...item, size: 18, modifiedAt: '2026-12-10T12:00:00Z' }],
        total: 1,
        limit: 100,
        offset: 0,
      },
    })
  })
  await page.goto('/e2e/fixture.html?readonly&theme=' + colorScheme)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Intake').click()
  await expect(button('Draft.txt')).toBeVisible()
  await button('View').click()
  await page.getByRole('menuitem', { name: 'Use this folder as session inbox' }).click()
  await expect(button('Refresh inbox')).toBeVisible()
  await expect(button('Upload files')).toBeDisabled()
  await button('Actions for Draft.txt').click()
  await page.getByRole('menuitem', { name: 'Preview text' }).press('Enter')
  await expect(page.getByRole('dialog').locator('pre')).toHaveText('Synthetic document')
  await page.keyboard.press('Escape')
  await expect(button('Actions for Draft.txt')).toBeFocused()
  await button('Select items').click()
  await button('Draft.txt').click()
  await expect(button('Move to…')).toHaveCount(0)
  await page.reload()
  await expect(button('Intake')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Session inbox' })).toHaveCount(0)
  expect(calls.every((call) => call.startsWith('GET '))).toBe(true)
})

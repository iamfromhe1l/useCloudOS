import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { type FixtureEntry, MODIFIED } from './files-fixtures'

const longName = 'House insurance and household documents for the upcoming annual renewal.pdf'
const entries: FixtureEntry[] = [
  { name: 'Family', path: 'Family', kind: 'directory', size: 0, modifiedAt: MODIFIED },
  { name: 'Home & bills', path: 'Home & bills', kind: 'directory', size: 0, modifiedAt: MODIFIED },
  { name: longName, path: longName, kind: 'file', size: 2_400_000, modifiedAt: MODIFIED },
  {
    name: 'Kitchen photo.jpg',
    path: 'Kitchen photo.jpg',
    kind: 'file',
    size: 3_800_000,
    modifiedAt: MODIFIED,
  },
  {
    name: 'Weekend plans.txt',
    path: 'Weekend plans.txt',
    kind: 'file',
    size: 4096,
    modifiedAt: MODIFIED,
  },
]

test('Files workspace keeps navigation, complete names and details reachable', async ({
  page,
  baseURL,
  colorScheme,
}, info) => {
  const unexpected: string[] = []
  await page.route('**/*', (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== baseURL || request.method() !== 'GET') {
      unexpected.push(request.method() + ' ' + url.pathname)
      return route.abort()
    }
    if (url.pathname === '/api/apps/files/root')
      return route.fulfill({
        json: {
          name: 'Shared storage',
          writable: true,
          availableBytes: 30 * 1024 ** 3,
          totalBytes: 64 * 1024 ** 3,
          maxUploadBytes: 10 * 1024 ** 2,
        },
      })
    if (url.pathname === '/api/apps/files/entries') {
      const path = url.searchParams.get('path') ?? ''
      const visible = path ? [] : entries
      return route.fulfill({
        json: { entries: visible, total: visible.length, offset: 0, limit: 100 },
      })
    }
    if (url.pathname.startsWith('/api/')) {
      unexpected.push(url.pathname)
      return route.abort()
    }
    return route.continue()
  })
  await page.goto('/e2e/fixture.html?theme=' + (colorScheme === 'light' ? 'light' : 'dark'))
  const list = page.getByRole('list', { name: 'Files and folders' })
  const name = list.getByRole('button', { name: longName, exact: true })
  await expect(name).toBeVisible()
  const rail = page.getByRole('complementary', { name: 'Storage locations' })
  if (info.project.name.startsWith('desktop')) await expect(rail).toBeVisible()
  else await expect(rail).toHaveCount(0)
  const capture = async (state: string) => {
    await page.evaluate(() => document.fonts.ready)
    const { violations } = await new AxeBuilder({ page })
      .include('usecloud-files-v0-4-0')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(violations).toEqual([])
    await page.screenshot({ path: info.outputPath(state + '.png'), animations: 'disabled' })
  }
  await name.focus()
  await page.keyboard.press('Enter')
  await expect(name).toHaveAttribute('aria-pressed', 'true')
  await capture('loaded-selection')
  const opener = list.getByRole('button', { name: 'Actions for ' + longName })
  await opener.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'Details', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Entry details' })
  await expect(dialog.getByText(longName, { exact: true }).first()).toBeVisible()
  const close = dialog.getByRole('button', { name: 'Close' })
  await expect(close).toBeFocused()
  await expect(close).toBeInViewport({ ratio: 1 })
  await capture('details')
  await page.keyboard.press('Escape')
  await expect(opener).toBeFocused()
  if (info.project.name.startsWith('desktop')) {
    await list.getByRole('button', { name: 'Family', exact: true }).click()
    await expect(page.getByText('No files here')).toBeVisible()
    await rail.getByRole('button', { name: 'Open Shared storage root' }).click()
    await expect(name).toBeVisible()
  }
  if (info.project.name.startsWith('compact')) {
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%'
    })
    await expect(page.getByRole('textbox', { name: 'Search this folder' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Upload files' })).toBeVisible()
    await opener.scrollIntoViewIfNeeded()
    await expect(opener).toBeInViewport({ ratio: 1 })
    await opener.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('menuitem', { name: 'Details', exact: true }).click()
    await expect(close).toBeFocused()
    await expect(close).toBeInViewport({ ratio: 1 })
    await expect(dialog.locator('.files-detail-icon')).toBeHidden()
    await capture('details-at-200-percent')
    await page.keyboard.press('Escape')
    await expect(opener).toBeFocused()
  }
  expect(unexpected).toEqual([])
})
